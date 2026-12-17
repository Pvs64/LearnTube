import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface TranscriptSourceDocument extends Document {
  ownerId: Types.ObjectId;
  videoRef: Types.ObjectId;
  kind: "upload_audio" | "upload_text" | "licensed_provider";
  providerName?: string;
  authorizedByUser: boolean;
  originalFileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  tempStorageKey?: string;
  rawAudioDeletedAt?: Date;
  retentionExpiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const transcriptSourceSchema = new Schema<TranscriptSourceDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    videoRef: { type: Schema.Types.ObjectId, ref: "Video", required: true, index: true },
    kind: {
      type: String,
      enum: ["upload_audio", "upload_text", "licensed_provider"],
      required: true
    },
    providerName: { type: String, trim: true },
    authorizedByUser: { type: Boolean, default: false, required: true },
    originalFileName: { type: String, trim: true },
    mimeType: { type: String, trim: true },
    fileSizeBytes: { type: Number, min: 0 },
    tempStorageKey: { type: String, trim: true },
    rawAudioDeletedAt: { type: Date },
    retentionExpiresAt: { type: Date, index: true }
  },
  { timestamps: true, collection: "transcriptSources" }
);

export const TranscriptSourceModel: Model<TranscriptSourceDocument> =
  model<TranscriptSourceDocument>("TranscriptSource", transcriptSourceSchema);
