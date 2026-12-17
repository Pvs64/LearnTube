import {
  alignTranslatedParagraphs,
  buildTranslationSystemPrompt,
  containsDevanagariScript,
  extractTechnicalTerms,
  type OutputLanguage,
  type TranscriptParagraph,
  type TranslateSelectionResultDto,
  type TranslationDto
} from "@learntube/shared";
import OpenAI from "openai";
import type { ApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import {
  TranscriptModel,
  TranslationModel,
  UsageLogModel,
  type TranslationDocument
} from "../models";

export interface LanguageModelProvider {
  readonly modelName: string;
  translateBatch(input: {
    paragraphs: readonly string[];
    targetLanguage: OutputLanguage;
    sourceLanguage: string;
    preservedTerms: readonly string[];
  }): Promise<{ translations: string[]; tokensUsed: number }>;
  translateSnippet(input: {
    text: string;
    targetLanguage: OutputLanguage;
    contextHint?: string;
    preservedTerms: readonly string[];
  }): Promise<{ translatedText: string; tokensUsed: number }>;
}

export class OpenAILanguageProvider implements LanguageModelProvider {
  readonly modelName: string;
  private readonly client: OpenAI;

  constructor(apiKey: string, modelName = "gpt-4o-mini") {
    this.client = new OpenAI({ apiKey });
    this.modelName = modelName;
  }

  async translateBatch(input: {
    paragraphs: readonly string[];
    targetLanguage: OutputLanguage;
    sourceLanguage: string;
    preservedTerms: readonly string[];
  }): Promise<{ translations: string[]; tokensUsed: number }> {
    const systemPrompt = buildTranslationSystemPrompt(input.targetLanguage);
    const numbered = input.paragraphs.map((text, idx) => `[${idx}] ${text}`).join("\n\n");
    const termsNote =
      input.preservedTerms.length > 0
        ? `Technical terms to preserve verbatim: ${input.preservedTerms.join(", ")}.`
        : "";

    const response = await this.client.chat.completions.create({
      model: this.modelName,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: [
            `Source language: ${input.sourceLanguage}.`,
            termsNote,
            `Return a JSON object: {"paragraphs": string[]} with exactly ${input.paragraphs.length} items matching each numbered paragraph in order.`,
            "",
            numbered
          ]
            .filter(Boolean)
            .join("\n")
        }
      ]
    });

    const content = response.choices[0]?.message?.content ?? "{}";
    let parsed: { paragraphs?: unknown };
    try {
      parsed = JSON.parse(content) as { paragraphs?: unknown };
    } catch {
      throw new AppError(502, "AI_RESPONSE_INVALID", "Language model returned malformed JSON");
    }

    const rawList = Array.isArray(parsed.paragraphs) ? parsed.paragraphs : [];
    const translations = input.paragraphs.map((orig, idx) => {
      const candidate = rawList[idx];
      return typeof candidate === "string" && candidate.trim().length > 0
        ? candidate.trim()
        : orig;
    });

    if (
      input.targetLanguage === "hinglish" &&
      translations.some((text) => containsDevanagariScript(text))
    ) {
      throw new AppError(
        502,
        "HINGLISH_SCRIPT_VIOLATION",
        "Hinglish output contained Devanagari script instead of Roman script"
      );
    }

    return {
      translations,
      tokensUsed: response.usage?.total_tokens ?? 0
    };
  }

  async translateSnippet(input: {
    text: string;
    targetLanguage: OutputLanguage;
    contextHint?: string;
    preservedTerms: readonly string[];
  }): Promise<{ translatedText: string; tokensUsed: number }> {
    const systemPrompt = buildTranslationSystemPrompt(input.targetLanguage);
    const response = await this.client.chat.completions.create({
      model: this.modelName,
      temperature: 0.2,
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: [
            input.contextHint ? `Context: ${input.contextHint}` : "",
            input.preservedTerms.length > 0
              ? `Preserve terms verbatim: ${input.preservedTerms.join(", ")}`
              : "",
            "Translate the selected excerpt only. Output plain text without extra commentary:",
            input.text
          ]
            .filter(Boolean)
            .join("\n\n")
        }
      ]
    });

    const translatedText = response.choices[0]?.message?.content?.trim() ?? "";
    if (!translatedText) {
      throw new AppError(502, "AI_EMPTY_RESPONSE", "Translation model returned an empty response");
    }

    if (input.targetLanguage === "hinglish" && containsDevanagariScript(translatedText)) {
      throw new AppError(
        502,
        "HINGLISH_SCRIPT_VIOLATION",
        "Hinglish output must use Roman script only"
      );
    }

    return {
      translatedText,
      tokensUsed: response.usage?.total_tokens ?? 0
    };
  }
}

export function createLanguageModelProvider(env: ApiEnv): LanguageModelProvider {
  if (!env.OPENAI_API_KEY) {
    return {
      modelName: "unconfigured",
      async translateBatch() {
        throw new AppError(
          503,
          "AI_NOT_CONFIGURED",
          "OPENAI_API_KEY is required for English and Hinglish transcript translation"
        );
      },
      async translateSnippet() {
        throw new AppError(
          503,
          "AI_NOT_CONFIGURED",
          "OPENAI_API_KEY is required for text translation"
        );
      }
    };
  }

  return new OpenAILanguageProvider(env.OPENAI_API_KEY);
}

export function mapTranslationToDto(doc: TranslationDocument): TranslationDto {
  return {
    id: String(doc._id),
    videoId: doc.videoId,
    transcriptRef: String(doc.transcriptRef),
    targetLanguage: doc.targetLanguage,
    sourceLanguage: doc.sourceLanguage,
    translatedText: doc.translatedText,
    paragraphs: doc.paragraphs,
    preservedTerms: doc.preservedTerms,
    modelUsed: doc.modelUsed,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString()
  };
}

export async function translateParagraphsInBatches(options: {
  sourceParagraphs: readonly TranscriptParagraph[];
  targetLanguage: OutputLanguage;
  sourceLanguage: string;
  provider: LanguageModelProvider;
  batchSize?: number;
  onProgress?: (percent: number) => Promise<void> | void;
}): Promise<{
  paragraphs: ReturnType<typeof alignTranslatedParagraphs>;
  translatedText: string;
  preservedTerms: string[];
  totalTokens: number;
}> {
  const batchSize = options.batchSize ?? 8;
  const fullSourceText = options.sourceParagraphs.map((p) => p.text).join("\n\n");
  const preservedTerms = extractTechnicalTerms(fullSourceText);

  const translatedStrings: string[] = [];
  let totalTokens = 0;

  for (let i = 0; i < options.sourceParagraphs.length; i += batchSize) {
    const slice = options.sourceParagraphs.slice(i, i + batchSize);
    const batchResult = await options.provider.translateBatch({
      paragraphs: slice.map((p) => p.text),
      targetLanguage: options.targetLanguage,
      sourceLanguage: options.sourceLanguage,
      preservedTerms
    });
    translatedStrings.push(...batchResult.translations);
    totalTokens += batchResult.tokensUsed;

    if (options.onProgress) {
      const done = Math.min(options.sourceParagraphs.length, i + slice.length);
      const percent = Math.round((done / Math.max(1, options.sourceParagraphs.length)) * 90);
      await options.onProgress(percent);
    }
  }

  const aligned = alignTranslatedParagraphs(options.sourceParagraphs, translatedStrings);
  return {
    paragraphs: aligned,
    translatedText: aligned.map((p) => p.translatedText).join("\n\n"),
    preservedTerms,
    totalTokens
  };
}

export async function translateAndPersistTranscript(options: {
  ownerId: string;
  videoId: string;
  targetLanguage: OutputLanguage;
  forceRegenerate?: boolean;
  provider: LanguageModelProvider;
  onProgress?: (percent: number) => Promise<void> | void;
}): Promise<TranslationDto> {
  if (!options.forceRegenerate) {
    const cached = await TranslationModel.findOne({
      ownerId: options.ownerId,
      videoId: options.videoId,
      targetLanguage: options.targetLanguage
    });
    if (cached) {
      return mapTranslationToDto(cached);
    }
  }

  const transcript = await TranscriptModel.findOne({
    ownerId: options.ownerId,
    videoId: options.videoId
  });
  if (!transcript) {
    throw AppError.notFound("Transcript must be acquired before translating");
  }

  const sourceParagraphs: TranscriptParagraph[] =
    transcript.paragraphs.length > 0
      ? transcript.paragraphs
      : [
          {
            index: 0,
            startSeconds: 0,
            endSeconds: 0,
            text: transcript.normalizedText || transcript.originalText,
            segmentIndices: []
          }
        ];

  const result = await translateParagraphsInBatches({
    sourceParagraphs,
    targetLanguage: options.targetLanguage,
    sourceLanguage: transcript.language,
    provider: options.provider,
    onProgress: options.onProgress
  });

  const saved = await TranslationModel.findOneAndUpdate(
    {
      ownerId: options.ownerId,
      videoId: options.videoId,
      targetLanguage: options.targetLanguage
    },
    {
      $set: {
        transcriptRef: transcript._id,
        videoRef: transcript.videoRef,
        sourceLanguage: transcript.language,
        translatedText: result.translatedText,
        paragraphs: result.paragraphs,
        preservedTerms: result.preservedTerms,
        modelUsed: options.provider.modelName
      },
      $setOnInsert: {
        ownerId: options.ownerId,
        videoId: options.videoId,
        targetLanguage: options.targetLanguage
      }
    },
    { upsert: true, new: true }
  );

  if (result.totalTokens > 0) {
    await UsageLogModel.create({
      userId: options.ownerId,
      feature: "translation",
      units: result.totalTokens,
      estimatedCostUsd: Number(((result.totalTokens / 1_000_000) * 0.6).toFixed(6)),
      metadata: {
        videoId: options.videoId,
        targetLanguage: options.targetLanguage,
        model: options.provider.modelName
      }
    });
  }

  return mapTranslationToDto(saved);
}

export async function translateSelectedSnippet(options: {
  ownerId: string;
  text: string;
  targetLanguage: OutputLanguage;
  contextHint?: string;
  provider: LanguageModelProvider;
}): Promise<TranslateSelectionResultDto> {
  const preservedTerms = extractTechnicalTerms(options.text);
  const result = await options.provider.translateSnippet({
    text: options.text,
    targetLanguage: options.targetLanguage,
    contextHint: options.contextHint,
    preservedTerms
  });

  if (result.tokensUsed > 0) {
    await UsageLogModel.create({
      userId: options.ownerId,
      feature: "translation",
      units: result.tokensUsed,
      estimatedCostUsd: Number(((result.tokensUsed / 1_000_000) * 0.6).toFixed(6)),
      metadata: {
        selectionTranslation: true,
        targetLanguage: options.targetLanguage,
        model: options.provider.modelName
      }
    });
  }

  return {
    targetLanguage: options.targetLanguage,
    originalText: options.text,
    translatedText: result.translatedText,
    preservedTerms
  };
}
