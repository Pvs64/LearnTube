import {
  containsDevanagariScript,
  formatSecondsToTimestamp,
  rankChunksHybrid,
  type AskAiResponseDto,
  type AskQuestionInput,
  type ChatMessageDto,
  type CitationDto,
  type ConversationDto,
  type ExplanationStyle,
  type OutputLanguage,
  type RankedChunkResult
} from "@learntube/shared";
import { isValidObjectId } from "mongoose";
import OpenAI from "openai";
import type { ApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import {
  ConversationModel,
  MessageModel,
  TranscriptChunkModel,
  TranscriptModel,
  UsageLogModel,
  type ConversationDocument,
  type MessageDocument
} from "../models";

export interface RagAnswerResult {
  answer: string;
  citedChunkIndices: number[];
  groundedInVideo: boolean;
  beyondVideoScopeNote?: string;
  tokensUsed: number;
}

export interface RagAiProvider {
  readonly chatModelName: string;
  readonly embeddingModelName: string;
  embedTexts(texts: readonly string[]): Promise<{ embeddings: number[][]; tokensUsed: number }>;
  answerQuestion(input: {
    question: string;
    language: OutputLanguage;
    style: ExplanationStyle;
    contextChunks: readonly RankedChunkResult[];
    history: readonly { role: "user" | "assistant"; content: string }[];
  }): Promise<RagAnswerResult>;
}

function getStyleDirective(style: ExplanationStyle): string {
  switch (style) {
    case "detailed":
      return "Give a thorough, step-by-step technical explanation covering nuances from the transcript.";
    case "examples":
      return "Explain clearly using relatable, concrete real-world examples while tying back to the lecture.";
    default:
      return "Give a clear, simple, intuitive explanation that is easy to understand quickly.";
  }
}

function getLanguageDirective(language: OutputLanguage): string {
  if (language === "hinglish") {
    return "Respond in natural Hinglish (conversational Hindi-English mix written strictly in Roman script — NEVER use Devanagari script and NEVER pure Hindi). Preserve technical terms in English.";
  }
  return "Respond in clear, natural English while preserving technical terms.";
}

export class OpenAIRagAiProvider implements RagAiProvider {
  readonly chatModelName: string;
  readonly embeddingModelName: string;
  private readonly client: OpenAI;

  constructor(
    apiKey: string,
    chatModelName = "gpt-4o-mini",
    embeddingModelName = "text-embedding-3-small"
  ) {
    this.client = new OpenAI({ apiKey });
    this.chatModelName = chatModelName;
    this.embeddingModelName = embeddingModelName;
  }

  async embedTexts(
    texts: readonly string[]
  ): Promise<{ embeddings: number[][]; tokensUsed: number }> {
    if (texts.length === 0) {
      return { embeddings: [], tokensUsed: 0 };
    }

    const response = await this.client.embeddings.create({
      model: this.embeddingModelName,
      input: [...texts]
    });

    const sorted = [...response.data].sort((a, b) => a.index - b.index);
    return {
      embeddings: sorted.map((item) => item.embedding),
      tokensUsed: response.usage?.total_tokens ?? 0
    };
  }

  async answerQuestion(input: {
    question: string;
    language: OutputLanguage;
    style: ExplanationStyle;
    contextChunks: readonly RankedChunkResult[];
    history: readonly { role: "user" | "assistant"; content: string }[];
  }): Promise<RagAnswerResult> {
    const contextText = input.contextChunks
      .map(
        (chunk) =>
          `[Chunk ${chunk.chunkIndex} | ${formatSecondsToTimestamp(chunk.startSeconds)} - ${formatSecondsToTimestamp(chunk.endSeconds)}]\n${chunk.text}`
      )
      .join("\n\n");

    const systemPrompt = [
      "You are LearnTube AI Ask AI — a transcript-grounded learning assistant.",
      "Answer the user's question primarily using the retrieved video transcript chunks.",
      "Rules:",
      "1. Cite the chunk indices you used in `citedChunkIndices`.",
      "2. If the transcript does NOT fully cover the question or you include extra background knowledge beyond the video, set `groundedInVideo` to false (or true if partially covered) and explicitly explain what goes beyond the video in `beyondVideoScopeNote`.",
      `3. ${getStyleDirective(input.style)}`,
      `4. ${getLanguageDirective(input.language)}`
    ].join("\n");

    const historyMessages = input.history.slice(-6).map((m) => ({
      role: m.role,
      content: m.content
    }));

    const response = await this.client.chat.completions.create({
      model: this.chatModelName,
      temperature: 0.25,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        ...historyMessages,
        {
          role: "user",
          content: [
            "Retrieved transcript context:",
            contextText || "(No relevant transcript chunks matched.)",
            "",
            `Question: ${input.question}`,
            "",
            'Return JSON: {"answer": string, "citedChunkIndices": number[], "groundedInVideo": boolean, "beyondVideoScopeNote": string | null}'
          ].join("\n")
        }
      ]
    });

    const raw = response.choices[0]?.message?.content ?? "{}";
    if (input.language === "hinglish" && containsDevanagariScript(raw)) {
      throw new AppError(
        502,
        "HINGLISH_SCRIPT_VIOLATION",
        "Ask AI Hinglish response must use Roman script only"
      );
    }

    const parsed = JSON.parse(raw) as Partial<{
      answer: string;
      citedChunkIndices: number[];
      groundedInVideo: boolean;
      beyondVideoScopeNote: string | null;
    }>;

    return {
      answer: parsed.answer?.trim() || "I could not generate an answer from the transcript.",
      citedChunkIndices: Array.isArray(parsed.citedChunkIndices)
        ? parsed.citedChunkIndices.filter((n) => typeof n === "number")
        : [],
      groundedInVideo: parsed.groundedInVideo !== false,
      ...(parsed.beyondVideoScopeNote ? { beyondVideoScopeNote: parsed.beyondVideoScopeNote } : {}),
      tokensUsed: response.usage?.total_tokens ?? 0
    };
  }
}

export function createRagAiProvider(env: ApiEnv): RagAiProvider {
  if (!env.OPENAI_API_KEY) {
    return {
      chatModelName: "unconfigured",
      embeddingModelName: "unconfigured",
      async embedTexts() {
        throw AppError.badRequest("OPENAI_API_KEY is required for generating RAG embeddings");
      },
      async answerQuestion() {
        throw AppError.badRequest("OPENAI_API_KEY is required for Ask AI");
      }
    };
  }

  return new OpenAIRagAiProvider(env.OPENAI_API_KEY);
}

export function mapConversationToDto(doc: ConversationDocument): ConversationDto {
  return {
    id: String(doc._id),
    videoId: doc.videoId,
    title: doc.title,
    language: doc.language,
    messageCount: doc.messageCount,
    lastMessageAt: doc.lastMessageAt.toISOString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString()
  };
}

export function mapMessageToDto(doc: MessageDocument): ChatMessageDto {
  return {
    id: String(doc._id),
    conversationId: String(doc.conversationRef),
    role: doc.role,
    content: doc.content,
    language: doc.language,
    style: doc.style,
    citations: doc.citations,
    groundedInVideo: doc.groundedInVideo,
    beyondVideoScopeNote: doc.beyondVideoScopeNote,
    createdAt: doc.createdAt.toISOString()
  };
}

export async function generateEmbeddingsForTranscript(options: {
  ownerId: string;
  videoId: string;
  forceRegenerate?: boolean;
  provider: RagAiProvider;
  onProgress?: (percent: number) => Promise<void> | void;
}): Promise<{ embeddedCount: number; totalChunks: number }> {
  const transcript = await TranscriptModel.findOne({
    ownerId: options.ownerId,
    videoId: options.videoId
  });
  if (!transcript) {
    throw AppError.notFound("Transcript must be acquired before generating embeddings");
  }

  const chunks = await TranscriptChunkModel.find({ transcriptRef: transcript._id }).sort({
    chunkIndex: 1
  });
  if (chunks.length === 0) {
    return { embeddedCount: 0, totalChunks: 0 };
  }

  const toEmbed = options.forceRegenerate
    ? chunks
    : chunks.filter((c) => !c.embedding || c.embedding.length === 0);

  if (toEmbed.length === 0) {
    return { embeddedCount: 0, totalChunks: chunks.length };
  }

  const batchSize = 20;
  let totalTokens = 0;

  for (let i = 0; i < toEmbed.length; i += batchSize) {
    const batch = toEmbed.slice(i, i + batchSize);
    const res = await options.provider.embedTexts(batch.map((c) => c.text));
    totalTokens += res.tokensUsed;

    for (let j = 0; j < batch.length; j++) {
      const chunkDoc = batch[j];
      const vector = res.embeddings[j];
      if (chunkDoc && vector) {
        chunkDoc.embedding = vector;
        await chunkDoc.save();
      }
    }

    if (options.onProgress) {
      const done = Math.min(toEmbed.length, i + batch.length);
      await options.onProgress(Math.round((done / toEmbed.length) * 100));
    }
  }

  if (totalTokens > 0) {
    await UsageLogModel.create({
      userId: options.ownerId,
      feature: "ask_ai",
      units: totalTokens,
      estimatedCostUsd: Number(((totalTokens / 1_000_000) * 0.02).toFixed(6)),
      metadata: {
        operation: "embedding_generation",
        videoId: options.videoId,
        chunksEmbedded: toEmbed.length
      }
    });
  }

  return { embeddedCount: toEmbed.length, totalChunks: chunks.length };
}

export function buildCitationsFromChunks(
  retrievedChunks: readonly RankedChunkResult[],
  citedIndices: readonly number[]
): CitationDto[] {
  const byIdx = new Map(retrievedChunks.map((c) => [c.chunkIndex, c]));
  const targetIndices =
    citedIndices.length > 0
      ? citedIndices
      : retrievedChunks.filter((c) => c.score > 0.1).slice(0, 2).map((c) => c.chunkIndex);

  const citations: CitationDto[] = [];
  const seen = new Set<number>();
  for (const idx of targetIndices) {
    if (seen.has(idx)) continue;
    const chunk = byIdx.get(idx);
    if (!chunk) continue;
    seen.add(idx);
    citations.push({
      chunkIndex: chunk.chunkIndex,
      startSeconds: chunk.startSeconds,
      endSeconds: chunk.endSeconds,
      excerpt: chunk.text.slice(0, 160).trim()
    });
  }
  return citations;
}

export async function askQuestionWithRag(options: {
  ownerId: string;
  input: AskQuestionInput;
  provider: RagAiProvider;
}): Promise<AskAiResponseDto> {
  const { ownerId, input, provider } = options;

  const transcript = await TranscriptModel.findOne({ ownerId, videoId: input.videoId });
  if (!transcript) {
    throw AppError.notFound("Transcript must be acquired before asking questions");
  }

  let conversation: ConversationDocument | null = null;
  if (input.conversationId) {
    if (!isValidObjectId(input.conversationId)) {
      throw AppError.badRequest("Invalid conversation ID");
    }
    conversation = await ConversationModel.findById(input.conversationId);
    if (!conversation) {
      throw AppError.notFound("Conversation not found");
    }
    if (String(conversation.ownerId) !== ownerId) {
      throw AppError.forbidden("You do not have access to this conversation");
    }
  } else {
    conversation = await ConversationModel.create({
      ownerId,
      videoRef: transcript.videoRef,
      videoId: input.videoId,
      title: input.question.slice(0, 80),
      language: input.language,
      messageCount: 0,
      lastMessageAt: new Date()
    });
  }

  // Ensure chunk embeddings exist for semantic + keyword hybrid retrieval.
  await generateEmbeddingsForTranscript({
    ownerId,
    videoId: input.videoId,
    provider
  });

  const chunks = await TranscriptChunkModel.find({ transcriptRef: transcript._id }).sort({
    chunkIndex: 1
  });

  let queryEmbedding: number[] | undefined;
  if (chunks.some((c) => c.embedding && c.embedding.length > 0)) {
    const qEmbedRes = await provider.embedTexts([input.question]);
    queryEmbedding = qEmbedRes.tokensUsed >= 0 ? qEmbedRes.embeddings[0] : undefined;
  }

  const rankedChunks = rankChunksHybrid({
    chunks: chunks.map((c) => ({
      chunkIndex: c.chunkIndex,
      startSeconds: c.startSeconds,
      endSeconds: c.endSeconds,
      text: c.text,
      topicHint: c.topicHint,
      embedding: c.embedding
    })),
    query: input.question,
    queryEmbedding,
    topK: 4
  });

  const priorMessages = await MessageModel.find({ conversationRef: conversation._id })
    .sort({ createdAt: 1 })
    .limit(12);

  const ragAnswer = await provider.answerQuestion({
    question: input.question,
    language: input.language,
    style: input.style,
    contextChunks: rankedChunks,
    history: priorMessages.map((m) => ({ role: m.role, content: m.content }))
  });

  const citations = buildCitationsFromChunks(rankedChunks, ragAnswer.citedChunkIndices);

  const userMsg = await MessageModel.create({
    ownerId,
    conversationRef: conversation._id,
    videoId: input.videoId,
    role: "user",
    content: input.question,
    language: input.language,
    style: input.style,
    citations: [],
    groundedInVideo: true
  });

  const assistantMsg = await MessageModel.create({
    ownerId,
    conversationRef: conversation._id,
    videoId: input.videoId,
    role: "assistant",
    content: ragAnswer.answer,
    language: input.language,
    style: input.style,
    citations,
    groundedInVideo: ragAnswer.groundedInVideo,
    beyondVideoScopeNote: ragAnswer.beyondVideoScopeNote
  });

  conversation.messageCount += 2;
  conversation.lastMessageAt = new Date();
  await conversation.save();

  if (ragAnswer.tokensUsed > 0) {
    await UsageLogModel.create({
      userId: ownerId,
      feature: "ask_ai",
      units: ragAnswer.tokensUsed,
      estimatedCostUsd: Number(((ragAnswer.tokensUsed / 1_000_000) * 0.6).toFixed(6)),
      metadata: {
        videoId: input.videoId,
        language: input.language,
        style: input.style
      }
    });
  }

  return {
    conversation: mapConversationToDto(conversation),
    userMessage: mapMessageToDto(userMsg),
    assistantMessage: mapMessageToDto(assistantMsg)
  };
}

export async function listOwnedConversations(
  ownerId: string,
  videoId: string
): Promise<ConversationDto[]> {
  const docs = await ConversationModel.find({ ownerId, videoId }).sort({ lastMessageAt: -1 });
  return docs.map(mapConversationToDto);
}

export async function getOwnedConversationMessages(
  ownerId: string,
  conversationId: string
): Promise<ChatMessageDto[]> {
  if (!isValidObjectId(conversationId)) {
    throw AppError.badRequest("Invalid conversation ID");
  }
  const conv = await ConversationModel.findById(conversationId);
  if (!conv) {
    throw AppError.notFound("Conversation not found");
  }
  if (String(conv.ownerId) !== ownerId) {
    throw AppError.forbidden("You do not have access to this conversation");
  }

  const msgs = await MessageModel.find({ conversationRef: conv._id }).sort({ createdAt: 1 });
  return msgs.map(mapMessageToDto);
}
