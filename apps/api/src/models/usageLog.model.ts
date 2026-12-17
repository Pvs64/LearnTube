import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface UsageLogDocument extends Document {
  userId: Types.ObjectId;
  feature: "transcription" | "translation" | "summary" | "notes" | "ask_ai" | "flashcards" | "quiz";
  units: number;
  estimatedCostUsd: number;
  metadata?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const usageLogSchema = new Schema<UsageLogDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    feature: {
      type: String,
      enum: ["transcription", "translation", "summary", "notes", "ask_ai", "flashcards", "quiz"],
      required: true,
      index: true
    },
    units: { type: Number, required: true, min: 0 },
    estimatedCostUsd: { type: Number, required: true, min: 0, default: 0 },
    metadata: { type: Schema.Types.Mixed }
  },
  { timestamps: true, collection: "usageLogs" }
);

usageLogSchema.index({ userId: 1, createdAt: -1 });

export const UsageLogModel: Model<UsageLogDocument> = model<UsageLogDocument>(
  "UsageLog",
  usageLogSchema
);
