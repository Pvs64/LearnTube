import type { SummaryDepth, SummarySection } from "@learntube/shared";
import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface SummaryDocument extends Document {
  ownerId: Types.ObjectId;
  transcriptRef: Types.ObjectId;
  videoRef: Types.ObjectId;
  videoId: string;
  depth: SummaryDepth;
  language: "english" | "hinglish";
  overview: string;
  keyTakeaways: string[];
  sections: SummarySection[];
  hierarchicalUsed: boolean;
  isSaved: boolean;
  modelUsed: string;
  createdAt: Date;
  updatedAt: Date;
}

const summarySectionSchema = new Schema<SummarySection>(
  {
    title: { type: String, required: true },
    startSeconds: { type: Number, required: true, default: 0 },
    endSeconds: { type: Number, required: true, default: 0 },
    summary: { type: String, required: true },
    bulletPoints: { type: [String], default: [] }
  },
  { _id: false }
);

const summarySchema = new Schema<SummaryDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    transcriptRef: {
      type: Schema.Types.ObjectId,
      ref: "Transcript",
      required: true,
      index: true
    },
    videoRef: { type: Schema.Types.ObjectId, ref: "Video", required: true, index: true },
    videoId: { type: String, required: true, index: true },
    depth: {
      type: String,
      enum: ["quick", "standard", "detailed", "topic_wise", "chapter_wise"],
      required: true
    },
    language: {
      type: String,
      enum: ["english", "hinglish"],
      required: true
    },
    overview: { type: String, required: true },
    keyTakeaways: { type: [String], default: [] },
    sections: { type: [summarySectionSchema], default: [] },
    hierarchicalUsed: { type: Boolean, default: false },
    isSaved: { type: Boolean, default: false, index: true },
    modelUsed: { type: String, default: "gpt-4o-mini" }
  },
  { timestamps: true, collection: "summaries" }
);

summarySchema.index({ ownerId: 1, videoId: 1, depth: 1, language: 1 }, { unique: true });

export const SummaryModel: Model<SummaryDocument> = model<SummaryDocument>("Summary", summarySchema);
