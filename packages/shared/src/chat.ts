import { z } from "zod";
import { outputLanguageSchema } from "./schemas";
import { isValidYouTubeVideoId } from "./youtube";

export const explanationStyleSchema = z.enum(["simple", "detailed", "examples"]);

export const askQuestionSchema = z.object({
  videoId: z.string().trim().refine((val) => isValidYouTubeVideoId(val), {
    message: "Must be a valid 11-character YouTube video ID"
  }),
  conversationId: z.string().trim().optional(),
  question: z.string().trim().min(2, "Question must be at least 2 characters").max(2000),
  language: outputLanguageSchema.default("english"),
  style: explanationStyleSchema.default("simple")
});

export const indexEmbeddingsSchema = z.object({
  videoId: z.string().trim().refine((val) => isValidYouTubeVideoId(val), {
    message: "Must be a valid 11-character YouTube video ID"
  }),
  forceRegenerate: z.boolean().optional().default(false)
});

export type ExplanationStyle = z.infer<typeof explanationStyleSchema>;
export type AskQuestionInput = z.infer<typeof askQuestionSchema>;
export type IndexEmbeddingsInput = z.infer<typeof indexEmbeddingsSchema>;

export interface CitationDto {
  chunkIndex: number;
  startSeconds: number;
  endSeconds: number;
  excerpt: string;
}

export interface ChatMessageDto {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  language: "english" | "hinglish";
  style?: ExplanationStyle;
  citations: CitationDto[];
  groundedInVideo: boolean;
  beyondVideoScopeNote?: string;
  createdAt: string;
}

export interface ConversationDto {
  id: string;
  videoId: string;
  title: string;
  language: "english" | "hinglish";
  messageCount: number;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface AskAiResponseDto {
  conversation: ConversationDto;
  userMessage: ChatMessageDto;
  assistantMessage: ChatMessageDto;
}

export const EXPLANATION_STYLE_OPTIONS: readonly {
  id: ExplanationStyle;
  label: string;
  description: string;
}[] = [
  { id: "simple", label: "Simple", description: "Clear, intuitive explanation" },
  { id: "detailed", label: "Detailed", description: "Deep step-by-step technical answer" },
  { id: "examples", label: "Examples", description: "Concept with real-world examples" }
] as const;

export interface RetrievableChunk {
  chunkIndex: number;
  startSeconds: number;
  endSeconds: number;
  text: string;
  topicHint?: string;
  embedding?: number[];
}

export interface RankedChunkResult extends RetrievableChunk {
  score: number;
  semanticScore: number;
  keywordScore: number;
}

/**
 * Computes cosine similarity between two equal-length embedding vectors.
 */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

const STOP_WORDS = new Set([
  "the",
  "is",
  "are",
  "was",
  "were",
  "a",
  "an",
  "and",
  "or",
  "in",
  "on",
  "of",
  "to",
  "for",
  "with",
  "what",
  "how",
  "why",
  "when",
  "between",
  "about",
  "explain",
  "kya",
  "hai",
  "kaise"
]);

function tokenizeForKeywordMatch(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+]+/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

/**
 * Computes normalized keyword overlap score (0..1) between query and chunk text.
 */
export function computeKeywordScore(query: string, text: string): number {
  const queryTokens = Array.from(new Set(tokenizeForKeywordMatch(query)));
  if (queryTokens.length === 0) return 0;

  const lowerText = text.toLowerCase();
  let matched = 0;
  for (const token of queryTokens) {
    if (lowerText.includes(token)) {
      matched += 1;
    }
  }
  return matched / queryTokens.length;
}

/**
 * Ranks transcript chunks using hybrid semantic cosine similarity + keyword overlap.
 */
export function rankChunksHybrid(options: {
  chunks: readonly RetrievableChunk[];
  query: string;
  queryEmbedding?: readonly number[];
  topK?: number;
  semanticWeight?: number;
}): RankedChunkResult[] {
  const topK = options.topK ?? 4;
  const semanticWeight = options.semanticWeight ?? 0.65;
  const keywordWeight = 1 - semanticWeight;

  const scored: RankedChunkResult[] = options.chunks.map((chunk) => {
    const semanticScore =
      options.queryEmbedding && chunk.embedding
        ? Math.max(0, cosineSimilarity(options.queryEmbedding, chunk.embedding))
        : 0;
    const keywordScore = computeKeywordScore(options.query, chunk.text);
    const hasSemantic = Boolean(options.queryEmbedding && chunk.embedding?.length);
    const score = hasSemantic
      ? semanticScore * semanticWeight + keywordScore * keywordWeight
      : keywordScore;

    return {
      ...chunk,
      score,
      semanticScore,
      keywordScore
    };
  });

  return scored.sort((a, b) => b.score - a.score).slice(0, topK);
}
