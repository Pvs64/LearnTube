import { z } from "zod";
import { isValidYouTubeVideoId } from "./youtube";

export const transcriptSourceKindSchema = z.enum([
  "upload_audio",
  "upload_text",
  "licensed_provider"
]);

export const transcriptTextFormatSchema = z.enum(["plain", "srt", "vtt"]);

export const processingJobTypeSchema = z.enum([
  "audio_transcription",
  "transcript_translation",
  "summary_generation",
  "embedding_generation",
  "flashcard_generation",
  "quiz_generation",
  "export_generation"
]);

export const processingJobStatusSchema = z.enum([
  "queued",
  "processing",
  "completed",
  "failed"
]);

export const uploadTextTranscriptSchema = z.object({
  videoId: z.string().trim().refine((val) => isValidYouTubeVideoId(val), {
    message: "Must be a valid 11-character YouTube video ID"
  }),
  title: z.string().trim().min(1).max(300).optional(),
  url: z.string().url().optional(),
  format: transcriptTextFormatSchema.default("plain"),
  content: z.string().trim().min(10, "Transcript content must be at least 10 characters").max(500_000),
  language: z.string().trim().min(2).max(20).optional(),
  authorized: z.literal(true, {
    errorMap: () => ({ message: "You must confirm authorization to process this transcript" })
  })
});

export const fetchLicensedTranscriptSchema = z.object({
  videoId: z.string().trim().refine((val) => isValidYouTubeVideoId(val), {
    message: "Must be a valid 11-character YouTube video ID"
  }),
  url: z.string().url().optional(),
  title: z.string().trim().min(1).max(300).optional(),
  preferredLanguage: z.string().trim().min(2).max(20).optional()
});

export type TranscriptSourceKind = z.infer<typeof transcriptSourceKindSchema>;
export type TranscriptTextFormat = z.infer<typeof transcriptTextFormatSchema>;
export type ProcessingJobType = z.infer<typeof processingJobTypeSchema>;
export type ProcessingJobStatus = z.infer<typeof processingJobStatusSchema>;
export type UploadTextTranscriptInput = z.infer<typeof uploadTextTranscriptSchema>;
export type FetchLicensedTranscriptInput = z.infer<typeof fetchLicensedTranscriptSchema>;

export interface TranscriptSegment {
  index: number;
  startSeconds: number;
  endSeconds: number;
  text: string;
  speaker?: string;
}

export interface TranscriptParagraph {
  index: number;
  startSeconds: number;
  endSeconds: number;
  text: string;
  segmentIndices: number[];
}

export interface TranscriptChunkDto {
  id: string;
  chunkIndex: number;
  startSeconds: number;
  endSeconds: number;
  text: string;
  topicHint?: string;
  tokenEstimate: number;
}

export interface TranscriptDto {
  id: string;
  videoId: string;
  videoRef: string;
  source: TranscriptSourceKind;
  language: string;
  originalText: string;
  normalizedText: string;
  segments: TranscriptSegment[];
  paragraphs: TranscriptParagraph[];
  chunks: TranscriptChunkDto[];
  rawAudioDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProcessingJobDto {
  jobId: string;
  type: ProcessingJobType;
  status: ProcessingJobStatus;
  videoId?: string;
  attempts: number;
  error?: string;
  progressPercent?: number;
  createdAt: string;
  updatedAt: string;
}

export interface TranscriptSearchMatch {
  segmentIndex: number;
  startSeconds: number;
  endSeconds: number;
  text: string;
}

export const SUPPORTED_AUDIO_MIME_TYPES = [
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
  "audio/ogg",
  "video/mp4",
  "video/webm"
] as const;

export const MAX_AUDIO_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_AUDIO_DURATION_SECONDS = 3 * 60 * 60; // 3 hours
export const AUDIO_CHUNK_MAX_BYTES = 20 * 1024 * 1024; // 20 MB per Whisper chunk
