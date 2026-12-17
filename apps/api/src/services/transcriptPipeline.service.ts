import {
  buildTopicAwareChunks,
  detectTranscriptLanguageHint,
  segmentIntoParagraphs,
  type TranscriptChunkDto,
  type TranscriptDto,
  type TranscriptSegment,
  type TranscriptSourceKind
} from "@learntube/shared";
import type { Types } from "mongoose";
import {
  TranscriptChunkModel,
  TranscriptModel,
  type TranscriptChunkDocument,
  type TranscriptDocument
} from "../models";

export type TranscriptChunkLike = Pick<
  TranscriptChunkDocument,
  "_id" | "chunkIndex" | "startSeconds" | "endSeconds" | "text" | "topicHint" | "tokenEstimate"
>;

export function mapTranscriptChunkToDto(chunk: TranscriptChunkLike): TranscriptChunkDto {
  return {
    id: String(chunk._id),
    chunkIndex: chunk.chunkIndex,
    startSeconds: chunk.startSeconds,
    endSeconds: chunk.endSeconds,
    text: chunk.text,
    topicHint: chunk.topicHint,
    tokenEstimate: chunk.tokenEstimate
  };
}

export function mapTranscriptToDto(
  transcript: TranscriptDocument,
  chunks: readonly TranscriptChunkLike[]
): TranscriptDto {
  return {
    id: String(transcript._id),
    videoId: transcript.videoId,
    videoRef: String(transcript.videoRef),
    source: transcript.source,
    language: transcript.language,
    originalText: transcript.originalText,
    normalizedText: transcript.normalizedText,
    segments: transcript.segments,
    paragraphs: transcript.paragraphs,
    chunks: chunks.map(mapTranscriptChunkToDto),
    rawAudioDeleted: transcript.rawAudioDeleted,
    createdAt: transcript.createdAt.toISOString(),
    updatedAt: transcript.updatedAt.toISOString()
  };
}

export interface PersistTranscriptInput {
  ownerId: Types.ObjectId | string;
  videoRef: Types.ObjectId | string;
  sourceRef?: Types.ObjectId | string;
  videoId: string;
  source: TranscriptSourceKind;
  language?: string;
  segments: TranscriptSegment[];
  rawAudioDeleted: boolean;
}

/**
 * Segments, chunks, and persists a normalized transcript and its topic-aware chunks.
 */
export async function persistProcessedTranscript(
  input: PersistTranscriptInput
): Promise<TranscriptDto> {
  const originalText = input.segments.map((s) => s.text).join(" ").replace(/\s+/g, " ").trim();
  const paragraphs = segmentIntoParagraphs(input.segments);
  const normalizedText = paragraphs.map((p) => p.text).join("\n\n");
  const language = input.language ?? detectTranscriptLanguageHint(originalText);
  const chunkDrafts = buildTopicAwareChunks(paragraphs);

  const transcript = await TranscriptModel.findOneAndUpdate(
    { ownerId: input.ownerId, videoId: input.videoId },
    {
      $set: {
        videoRef: input.videoRef,
        sourceRef: input.sourceRef,
        originalText,
        normalizedText,
        source: input.source,
        language,
        segments: input.segments,
        paragraphs,
        rawAudioDeleted: input.rawAudioDeleted
      },
      $setOnInsert: {
        ownerId: input.ownerId,
        videoId: input.videoId
      }
    },
    { upsert: true, new: true }
  );

  await TranscriptChunkModel.deleteMany({ transcriptRef: transcript._id });

  const insertedChunks =
    chunkDrafts.length > 0
      ? await TranscriptChunkModel.insertMany(
          chunkDrafts.map((draft) => ({
            ownerId: input.ownerId,
            transcriptRef: transcript._id,
            videoRef: input.videoRef,
            videoId: input.videoId,
            chunkIndex: draft.chunkIndex,
            startSeconds: draft.startSeconds,
            endSeconds: draft.endSeconds,
            text: draft.text,
            topicHint: draft.topicHint,
            tokenEstimate: draft.tokenEstimate
          }))
        )
      : [];

  return mapTranscriptToDto(transcript, insertedChunks);
}

export async function getOwnedTranscriptByVideoId(
  ownerId: string,
  videoId: string
): Promise<TranscriptDto | null> {
  const transcript = await TranscriptModel.findOne({ ownerId, videoId });
  if (!transcript) {
    return null;
  }

  const chunks = await TranscriptChunkModel.find({ transcriptRef: transcript._id }).sort({
    chunkIndex: 1
  });
  return mapTranscriptToDto(transcript, chunks);
}
