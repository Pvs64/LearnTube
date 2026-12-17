import type { TranslatedParagraph } from "@learntube/shared";
import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface TranslationDocument extends Document {
  ownerId: Types.ObjectId;
  transcriptRef: Types.ObjectId;
  videoRef: Types.ObjectId;
  videoId: string;
  targetLanguage: "english" | "hinglish";
  sourceLanguage: string;
  translatedText: string;
  paragraphs: TranslatedParagraph[];
  preservedTerms: string[];
  modelUsed: string;
  createdAt: Date;
  updatedAt: Date;
}

const translatedParagraphSchema = new Schema<TranslatedParagraph>(
  {
    index: { type: Number, required: true },
    startSeconds: { type: Number, required: true },
    endSeconds: { type: Number, required: true },
    originalText: { type: String, required: true },
    translatedText: { type: String, required: true }
  },
  { _id: false }
);

const translationSchema = new Schema<TranslationDocument>(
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
    targetLanguage: {
      type: String,
      enum: ["english", "hinglish"],
      required: true
    },
    sourceLanguage: { type: String, default: "unknown" },
    translatedText: { type: String, required: true },
    paragraphs: { type: [translatedParagraphSchema], default: [] },
    preservedTerms: { type: [String], default: [] },
    modelUsed: { type: String, default: "gpt-4o-mini" }
  },
  { timestamps: true, collection: "translations" }
);

translationSchema.index({ ownerId: 1, videoId: 1, targetLanguage: 1 }, { unique: true });

export const TranslationModel: Model<TranslationDocument> = model<TranslationDocument>(
  "Translation",
  translationSchema
);
