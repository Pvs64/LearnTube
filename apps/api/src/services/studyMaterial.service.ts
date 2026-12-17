import {
  containsDevanagariScript,
  formatSecondsToTimestamp,
  type GenerateNotesInput,
  type GenerateSummaryInput,
  type NoteConcept,
  type NoteDefinition,
  type NoteExamPoint,
  type NoteExample,
  type NoteFormula,
  type NoteTechnicalExplanation,
  type NoteTimestampReference,
  type NotesDto,
  type OutputLanguage,
  type SummaryDepth,
  type SummaryDto,
  type SummarySection,
  type UpdateNotesInput
} from "@learntube/shared";
import OpenAI from "openai";
import type { ApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import {
  NotesModel,
  SummaryModel,
  TranscriptChunkModel,
  TranscriptModel,
  UsageLogModel,
  type NotesDocument,
  type SummaryDocument
} from "../models";

export interface ChunkContextInput {
  chunkIndex: number;
  startSeconds: number;
  endSeconds: number;
  text: string;
  topicHint?: string;
  tokenEstimate: number;
}

export interface GeneratedSummaryPayload {
  overview: string;
  keyTakeaways: string[];
  sections: SummarySection[];
}

export interface GeneratedNotesPayload {
  definitions: NoteDefinition[];
  importantConcepts: NoteConcept[];
  examples: NoteExample[];
  formulas: NoteFormula[];
  technicalExplanations: NoteTechnicalExplanation[];
  examOrientedNotes: NoteExamPoint[];
  timestampReferences: NoteTimestampReference[];
}

export interface StudyMaterialAiProvider {
  readonly modelName: string;
  summarizeSection(input: {
    chunk: ChunkContextInput;
    language: OutputLanguage;
  }): Promise<{ section: SummarySection; tokensUsed: number }>;
  synthesizeSummary(input: {
    depth: SummaryDepth;
    language: OutputLanguage;
    content: string;
    sectionSummaries?: SummarySection[];
  }): Promise<{ payload: GeneratedSummaryPayload; tokensUsed: number }>;
  generateNotes(input: {
    language: OutputLanguage;
    content: string;
    focusExamOriented: boolean;
  }): Promise<{ payload: GeneratedNotesPayload; tokensUsed: number }>;
}

function getLanguageDirective(language: OutputLanguage): string {
  if (language === "hinglish") {
    return "Write all prose in natural Hinglish (conversational Hindi-English mix written strictly in Roman/Latin script — NEVER use Devanagari script and NEVER pure Hindi). Preserve all technical terms, formulas, and identifiers in English.";
  }
  return "Write in clear, professional, natural English while preserving all technical terms, formulas, and identifiers.";
}

function getDepthDirective(depth: SummaryDepth): string {
  switch (depth) {
    case "quick":
      return "Create a concise quick summary (2-3 sentence overview, 3-5 crisp key takeaways, minimal sections).";
    case "detailed":
      return "Create a thorough, detailed summary covering nuances, reasoning, and supporting points across all sections.";
    case "topic_wise":
      return "Organize the summary by distinct conceptual topics/themes, showing how ideas connect.";
    case "chapter_wise":
      return "Organize the summary into chronological chapters with accurate startSeconds/endSeconds timestamps.";
    default:
      return "Create a well-balanced standard lecture summary with clear overview, key takeaways, and sections.";
  }
}

function assertValidHinglish(language: OutputLanguage, rawText: string): void {
  if (language === "hinglish" && containsDevanagariScript(rawText)) {
    throw new AppError(
      502,
      "HINGLISH_SCRIPT_VIOLATION",
      "Generated Hinglish content must use Roman script only"
    );
  }
}

export class OpenAIStudyMaterialProvider implements StudyMaterialAiProvider {
  readonly modelName: string;
  private readonly client: OpenAI;

  constructor(apiKey: string, modelName = "gpt-4o-mini") {
    this.client = new OpenAI({ apiKey });
    this.modelName = modelName;
  }

  async summarizeSection(input: {
    chunk: ChunkContextInput;
    language: OutputLanguage;
  }): Promise<{ section: SummarySection; tokensUsed: number }> {
    const response = await this.client.chat.completions.create({
      model: this.modelName,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `You summarize lecture sections faithfully from the provided transcript chunk. ${getLanguageDirective(input.language)}`
        },
        {
          role: "user",
          content: [
            `Chunk [${formatSecondsToTimestamp(input.chunk.startSeconds)} - ${formatSecondsToTimestamp(input.chunk.endSeconds)}]:`,
            input.chunk.text,
            "",
            'Return JSON: {"title": string, "summary": string, "bulletPoints": string[]}'
          ].join("\n")
        }
      ]
    });

    const content = response.choices[0]?.message?.content ?? "{}";
    assertValidHinglish(input.language, content);
    const parsed = JSON.parse(content) as Partial<SummarySection>;

    return {
      section: {
        title: parsed.title?.trim() || input.chunk.topicHint || `Section ${input.chunk.chunkIndex + 1}`,
        startSeconds: input.chunk.startSeconds,
        endSeconds: input.chunk.endSeconds,
        summary: parsed.summary?.trim() || input.chunk.text.slice(0, 220),
        bulletPoints: Array.isArray(parsed.bulletPoints)
          ? parsed.bulletPoints.filter((b): b is string => typeof b === "string")
          : []
      },
      tokensUsed: response.usage?.total_tokens ?? 0
    };
  }

  async synthesizeSummary(input: {
    depth: SummaryDepth;
    language: OutputLanguage;
    content: string;
    sectionSummaries?: SummarySection[];
  }): Promise<{ payload: GeneratedSummaryPayload; tokensUsed: number }> {
    const sectionsText =
      input.sectionSummaries && input.sectionSummaries.length > 0
        ? input.sectionSummaries
            .map(
              (s) =>
                `[${formatSecondsToTimestamp(s.startSeconds)} - ${formatSecondsToTimestamp(s.endSeconds)}] ${s.title}: ${s.summary} | Points: ${s.bulletPoints.join("; ")}`
            )
            .join("\n")
        : input.content;

    const response = await this.client.chat.completions.create({
      model: this.modelName,
      temperature: 0.25,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `You are the LearnTube AI Summary Engine. ${getDepthDirective(input.depth)} ${getLanguageDirective(input.language)}`
        },
        {
          role: "user",
          content: [
            "Synthesize a cohesive summary preserving connections between topics:",
            sectionsText,
            "",
            'Return JSON: {"overview": string, "keyTakeaways": string[], "sections": [{"title": string, "startSeconds": number, "endSeconds": number, "summary": string, "bulletPoints": string[]}]}'
          ].join("\n")
        }
      ]
    });

    const raw = response.choices[0]?.message?.content ?? "{}";
    assertValidHinglish(input.language, raw);
    const parsed = JSON.parse(raw) as Partial<GeneratedSummaryPayload>;

    return {
      payload: {
        overview: parsed.overview?.trim() || "Summary generated.",
        keyTakeaways: Array.isArray(parsed.keyTakeaways)
          ? parsed.keyTakeaways.filter((k): k is string => typeof k === "string")
          : [],
        sections: Array.isArray(parsed.sections)
          ? parsed.sections.map((s) => ({
              title: String(s.title ?? "Section"),
              startSeconds: Number(s.startSeconds ?? 0),
              endSeconds: Number(s.endSeconds ?? 0),
              summary: String(s.summary ?? ""),
              bulletPoints: Array.isArray(s.bulletPoints) ? s.bulletPoints.map(String) : []
            }))
          : (input.sectionSummaries ?? [])
      },
      tokensUsed: response.usage?.total_tokens ?? 0
    };
  }

  async generateNotes(input: {
    language: OutputLanguage;
    content: string;
    focusExamOriented: boolean;
  }): Promise<{ payload: GeneratedNotesPayload; tokensUsed: number }> {
    const response = await this.client.chat.completions.create({
      model: this.modelName,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `You are the LearnTube AI Structured Notes Engine. Extract accurate study notes strictly grounded in the transcript. ${
            input.focusExamOriented
              ? "Prioritize exam-oriented clarity, definitions, formulas, and high-yield points."
              : ""
          } ${getLanguageDirective(input.language)}`
        },
        {
          role: "user",
          content: [
            input.content,
            "",
            'Return JSON with keys: "definitions" ([{term, definition, startSeconds?}]), "importantConcepts" ([{title, explanation, startSeconds?}]), "examples" ([{title, description, startSeconds?}]), "formulas" ([{name, expression, explanation, startSeconds?}]), "technicalExplanations" ([{topic, explanation, startSeconds?}]), "examOrientedNotes" ([{point, highYieldReason, startSeconds?}]), "timestampReferences" ([{label, startSeconds}]).'
          ].join("\n")
        }
      ]
    });

    const raw = response.choices[0]?.message?.content ?? "{}";
    assertValidHinglish(input.language, raw);
    const parsed = JSON.parse(raw) as Partial<GeneratedNotesPayload>;

    return {
      payload: {
        definitions: Array.isArray(parsed.definitions) ? parsed.definitions : [],
        importantConcepts: Array.isArray(parsed.importantConcepts) ? parsed.importantConcepts : [],
        examples: Array.isArray(parsed.examples) ? parsed.examples : [],
        formulas: Array.isArray(parsed.formulas) ? parsed.formulas : [],
        technicalExplanations: Array.isArray(parsed.technicalExplanations)
          ? parsed.technicalExplanations
          : [],
        examOrientedNotes: Array.isArray(parsed.examOrientedNotes) ? parsed.examOrientedNotes : [],
        timestampReferences: Array.isArray(parsed.timestampReferences)
          ? parsed.timestampReferences
          : []
      },
      tokensUsed: response.usage?.total_tokens ?? 0
    };
  }
}

export function createStudyMaterialAiProvider(env: ApiEnv): StudyMaterialAiProvider {
  if (!env.OPENAI_API_KEY) {
    return {
      modelName: "unconfigured",
      async summarizeSection() {
        throw AppError.badRequest(
          "OPENAI_API_KEY is required for AI summary generation"
        );
      },
      async synthesizeSummary() {
        throw AppError.badRequest(
          "OPENAI_API_KEY is required for AI summary generation"
        );
      },
      async generateNotes() {
        throw AppError.badRequest(
          "OPENAI_API_KEY is required for AI notes generation"
        );
      }
    };
  }

  return new OpenAIStudyMaterialProvider(env.OPENAI_API_KEY);
}

export function mapSummaryToDto(doc: SummaryDocument): SummaryDto {
  return {
    id: String(doc._id),
    videoId: doc.videoId,
    transcriptRef: String(doc.transcriptRef),
    depth: doc.depth,
    language: doc.language,
    overview: doc.overview,
    keyTakeaways: doc.keyTakeaways,
    sections: doc.sections,
    hierarchicalUsed: doc.hierarchicalUsed,
    isSaved: doc.isSaved,
    modelUsed: doc.modelUsed,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString()
  };
}

export function mapNotesToDto(doc: NotesDocument): NotesDto {
  return {
    id: String(doc._id),
    videoId: doc.videoId,
    transcriptRef: String(doc.transcriptRef),
    language: doc.language,
    selectedChunkIndices: doc.selectedChunkIndices,
    definitions: doc.definitions,
    importantConcepts: doc.importantConcepts,
    examples: doc.examples,
    formulas: doc.formulas,
    technicalExplanations: doc.technicalExplanations,
    examOrientedNotes: doc.examOrientedNotes,
    timestampReferences: doc.timestampReferences,
    customMarkdown: doc.customMarkdown,
    isSaved: doc.isSaved,
    modelUsed: doc.modelUsed,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString()
  };
}

/**
 * Runs direct or hierarchical (chunk -> section summaries -> global synthesis)
 * summarization depending on transcript chunk count / token size.
 */
export async function runHierarchicalSummarization(options: {
  chunks: readonly ChunkContextInput[];
  fallbackText: string;
  depth: SummaryDepth;
  language: OutputLanguage;
  provider: StudyMaterialAiProvider;
  hierarchicalThresholdChunks?: number;
  onProgress?: (percent: number) => Promise<void> | void;
}): Promise<{
  payload: GeneratedSummaryPayload;
  hierarchicalUsed: boolean;
  totalTokens: number;
}> {
  const threshold = options.hierarchicalThresholdChunks ?? 3;
  const totalTokensEstimate = options.chunks.reduce((sum, c) => sum + c.tokenEstimate, 0);
  const useHierarchical = options.chunks.length > threshold || totalTokensEstimate > 1500;

  let totalTokens = 0;

  if (useHierarchical && options.chunks.length > 0) {
    const sectionSummaries: SummarySection[] = [];
    for (let i = 0; i < options.chunks.length; i++) {
      const chunk = options.chunks[i];
      if (!chunk) continue;

      const secRes = await options.provider.summarizeSection({
        chunk,
        language: options.language
      });
      sectionSummaries.push(secRes.section);
      totalTokens += secRes.tokensUsed;

      if (options.onProgress) {
        await options.onProgress(Math.round(((i + 1) / options.chunks.length) * 75));
      }
    }

    const synthesis = await options.provider.synthesizeSummary({
      depth: options.depth,
      language: options.language,
      content: options.fallbackText,
      sectionSummaries
    });
    totalTokens += synthesis.tokensUsed;

    return {
      payload: synthesis.payload,
      hierarchicalUsed: true,
      totalTokens
    };
  }

  const directContent =
    options.chunks.length > 0
      ? options.chunks
          .map(
            (c) =>
              `[${formatSecondsToTimestamp(c.startSeconds)} - ${formatSecondsToTimestamp(c.endSeconds)}]\n${c.text}`
          )
          .join("\n\n")
      : options.fallbackText;

  const synthesis = await options.provider.synthesizeSummary({
    depth: options.depth,
    language: options.language,
    content: directContent
  });

  return {
    payload: synthesis.payload,
    hierarchicalUsed: false,
    totalTokens: synthesis.tokensUsed
  };
}

export async function generateAndPersistSummary(options: {
  ownerId: string;
  input: GenerateSummaryInput;
  provider: StudyMaterialAiProvider;
  onProgress?: (percent: number) => Promise<void> | void;
}): Promise<SummaryDto> {
  const { ownerId, input, provider } = options;

  if (!input.forceRegenerate) {
    const cached = await SummaryModel.findOne({
      ownerId,
      videoId: input.videoId,
      depth: input.depth,
      language: input.language
    });
    if (cached) {
      return mapSummaryToDto(cached);
    }
  }

  const transcript = await TranscriptModel.findOne({ ownerId, videoId: input.videoId });
  if (!transcript) {
    throw AppError.notFound("Transcript must be acquired before generating a summary");
  }

  const chunks = await TranscriptChunkModel.find({ transcriptRef: transcript._id }).sort({
    chunkIndex: 1
  });

  const result = await runHierarchicalSummarization({
    chunks: chunks.map((c) => ({
      chunkIndex: c.chunkIndex,
      startSeconds: c.startSeconds,
      endSeconds: c.endSeconds,
      text: c.text,
      topicHint: c.topicHint,
      tokenEstimate: c.tokenEstimate
    })),
    fallbackText: transcript.normalizedText || transcript.originalText,
    depth: input.depth,
    language: input.language,
    provider,
    onProgress: options.onProgress
  });

  const saved = await SummaryModel.findOneAndUpdate(
    {
      ownerId,
      videoId: input.videoId,
      depth: input.depth,
      language: input.language
    },
    {
      $set: {
        transcriptRef: transcript._id,
        videoRef: transcript.videoRef,
        overview: result.payload.overview,
        keyTakeaways: result.payload.keyTakeaways,
        sections: result.payload.sections,
        hierarchicalUsed: result.hierarchicalUsed,
        modelUsed: provider.modelName
      },
      $setOnInsert: {
        ownerId,
        videoId: input.videoId,
        depth: input.depth,
        language: input.language,
        isSaved: false
      }
    },
    { upsert: true, new: true }
  );

  if (result.totalTokens > 0) {
    await UsageLogModel.create({
      userId: ownerId,
      feature: "summary",
      units: result.totalTokens,
      estimatedCostUsd: Number(((result.totalTokens / 1_000_000) * 0.6).toFixed(6)),
      metadata: {
        videoId: input.videoId,
        depth: input.depth,
        language: input.language,
        hierarchicalUsed: result.hierarchicalUsed
      }
    });
  }

  return mapSummaryToDto(saved);
}

export async function generateAndPersistNotes(options: {
  ownerId: string;
  input: GenerateNotesInput;
  provider: StudyMaterialAiProvider;
}): Promise<NotesDto> {
  const { ownerId, input, provider } = options;

  const hasCustomSelection =
    (input.selectedChunkIndices && input.selectedChunkIndices.length > 0) ||
    Boolean(input.selectedSectionText?.trim());

  if (!input.forceRegenerate && !hasCustomSelection) {
    const cached = await NotesModel.findOne({
      ownerId,
      videoId: input.videoId,
      language: input.language
    });
    if (cached) {
      return mapNotesToDto(cached);
    }
  }

  const transcript = await TranscriptModel.findOne({ ownerId, videoId: input.videoId });
  if (!transcript) {
    throw AppError.notFound("Transcript must be acquired before generating notes");
  }

  let sourceText = "";
  if (input.selectedSectionText?.trim()) {
    sourceText = input.selectedSectionText.trim();
  } else {
    const chunks = await TranscriptChunkModel.find({ transcriptRef: transcript._id }).sort({
      chunkIndex: 1
    });
    const filtered =
      input.selectedChunkIndices && input.selectedChunkIndices.length > 0
        ? chunks.filter((c) => input.selectedChunkIndices?.includes(c.chunkIndex))
        : chunks;

    sourceText =
      filtered.length > 0
        ? filtered
            .map(
              (c) =>
                `[${formatSecondsToTimestamp(c.startSeconds)}]\n${c.text}`
            )
            .join("\n\n")
        : transcript.normalizedText || transcript.originalText;
  }

  const { payload, tokensUsed } = await provider.generateNotes({
    language: input.language,
    content: sourceText,
    focusExamOriented: input.focusExamOriented ?? true
  });

  const saved = await NotesModel.findOneAndUpdate(
    {
      ownerId,
      videoId: input.videoId,
      language: input.language
    },
    {
      $set: {
        transcriptRef: transcript._id,
        videoRef: transcript.videoRef,
        selectedChunkIndices: input.selectedChunkIndices,
        definitions: payload.definitions,
        importantConcepts: payload.importantConcepts,
        examples: payload.examples,
        formulas: payload.formulas,
        technicalExplanations: payload.technicalExplanations,
        examOrientedNotes: payload.examOrientedNotes,
        timestampReferences: payload.timestampReferences,
        customMarkdown: undefined,
        modelUsed: provider.modelName
      },
      $setOnInsert: {
        ownerId,
        videoId: input.videoId,
        language: input.language,
        isSaved: false
      }
    },
    { upsert: true, new: true }
  );

  if (tokensUsed > 0) {
    await UsageLogModel.create({
      userId: ownerId,
      feature: "notes",
      units: tokensUsed,
      estimatedCostUsd: Number(((tokensUsed / 1_000_000) * 0.6).toFixed(6)),
      metadata: {
        videoId: input.videoId,
        language: input.language,
        selectedChunks: input.selectedChunkIndices
      }
    });
  }

  return mapNotesToDto(saved);
}

export async function updateOwnedNotes(
  ownerId: string,
  videoId: string,
  language: OutputLanguage,
  input: UpdateNotesInput
): Promise<NotesDto> {
  const update: Record<string, unknown> = {};
  if (input.customMarkdown !== undefined) {
    update.customMarkdown = input.customMarkdown;
  }
  if (input.isSaved !== undefined) {
    update.isSaved = input.isSaved;
  }

  const updated = await NotesModel.findOneAndUpdate(
    { ownerId, videoId, language },
    { $set: update },
    { new: true }
  );

  if (!updated) {
    throw AppError.notFound("Notes not found for this video and language");
  }
  return mapNotesToDto(updated);
}
