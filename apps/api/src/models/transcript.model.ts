import type { TranscriptParagraph, TranscriptSegment } from "@learntube/shared";
import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface TranscriptDocument extends Document {
  ownerId: Types.ObjectId;
  videoRef: Types.ObjectId;
  sourceRef?: Types.ObjectId;
  videoId: string;
  originalText: string;
  normalizedText: string;
  source: "upload_audio" | "upload_text" | "licensed_provider";
  language: string;
  segments: TranscriptSegment[];
  paragraphs: TranscriptParagraph[];
  rawAudioDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const segmentSchema = new Schema<TranscriptSegment>(
  {
    index: { type: Number, required: true },
    startSeconds: { type: Number, required: true },
    endSeconds: { type: Number, required: true },
    text: { type: String, required: true },
    speaker: { type: String }
  },
  { _id: false }
);

const paragraphSchema = new Schema<TranscriptParagraph>(
  {
    index: { type: Number, required: true },
    startSeconds: { type: Number, required: true },
    endSeconds: { type: Number, required: true },
    text: { type: String, required: true },
    segmentIndices: { type: [Number], default: [] }
  },
  { _id: false }
);

const transcriptSchema = new Schema<TranscriptDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    videoRef: { type: Schema.Types.ObjectId, ref: "Video", required: true, index: true },
    sourceRef: { type: Schema.Types.ObjectId, ref: "TranscriptSource" },
    videoId: { type: String, required: true, index: true },
    originalText: { type: String, required: true },
    normalizedText: { type: String, required: true },
    source: {
      type: String,
      enum: ["upload_audio", "upload_text", "licensed_provider"],
      required: true
    },
    language: { type: String, default: "unknown" },
    segments: { type: [segmentSchema], default: [] },
    paragraphs: { type: [paragraphSchema], default: [] },
    rawAudioDeleted: { type: Boolean, default: true }
  },
  { timestamps: true, collection: "transcripts" }
);

transcriptSchema.index({ ownerId: 1, videoId: 1 }, { unique: true });

export const TranscriptModel: Model<TranscriptDocument> = model<TranscriptDocument>(
  "Transcript",
  transcriptSchema
);
