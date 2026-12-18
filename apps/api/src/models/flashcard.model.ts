import type { DifficultyLevel, FlashcardKnownStatus } from "@learntube/shared";
import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface FlashcardDocument extends Document {
  ownerId: Types.ObjectId;
  setRef: Types.ObjectId;
  videoId: string;
  index: number;
  question: string;
  answer: string;
  topic: string;
  difficulty: DifficultyLevel;
  status: FlashcardKnownStatus;
  isFavorite: boolean;
  sourceTimestampSeconds?: number;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  nextReviewAt: Date;
  lastReviewedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const flashcardSchema = new Schema<FlashcardDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    setRef: {
      type: Schema.Types.ObjectId,
      ref: "FlashcardSet",
      required: true,
      index: true
    },
    videoId: { type: String, required: true, index: true },
    index: { type: Number, required: true },
    question: { type: String, required: true },
    answer: { type: String, required: true },
    topic: { type: String, required: true, default: "General" },
    difficulty: {
      type: String,
      enum: ["easy", "medium", "hard"],
      default: "medium"
    },
    status: {
      type: String,
      enum: ["unseen", "known", "unknown"],
      default: "unseen"
    },
    isFavorite: { type: Boolean, default: false },
    sourceTimestampSeconds: { type: Number },
    easeFactor: { type: Number, default: 2.5 },
    intervalDays: { type: Number, default: 0 },
    repetitions: { type: Number, default: 0 },
    nextReviewAt: { type: Date, default: () => new Date(), index: true },
    lastReviewedAt: { type: Date }
  },
  { timestamps: true, collection: "flashcards" }
);

flashcardSchema.index({ setRef: 1, index: 1 });

export const FlashcardModel: Model<FlashcardDocument> = model<FlashcardDocument>(
  "Flashcard",
  flashcardSchema
);
