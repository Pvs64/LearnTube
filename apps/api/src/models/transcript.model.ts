import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface TranscriptDocument extends Document {
  ownerId: Types.ObjectId;
  videoRef: Types.ObjectId;
  originalText: string;
  normalizedText?: string;
  source: "upload_audio" | "upload_text" | "licensed_provider";
  language: string;
  createdAt: Date;
  updatedAt: Date;
}

const transcriptSchema = new Schema<TranscriptDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    videoRef: { type: Schema.Types.ObjectId, ref: "Video", required: true, index: true },
    originalText: { type: String, required: true },
    normalizedText: { type: String },
    source: {
      type: String,
      enum: ["upload_audio", "upload_text", "licensed_provider"],
      required: true
    },
    language: { type: String, default: "unknown" }
  },
  { timestamps: true, collection: "transcripts" }
);

export const TranscriptModel: Model<TranscriptDocument> = model<TranscriptDocument>(
  "Transcript",
  transcriptSchema
);
