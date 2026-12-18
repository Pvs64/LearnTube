import type { QuizQuestionResultDto } from "@learntube/shared";
import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface QuizAttemptDocument extends Document {
  ownerId: Types.ObjectId;
  quizRef: Types.ObjectId;
  videoId: string;
  score: number;
  totalQuestions: number;
  accuracyPercent: number;
  weakTopics: string[];
  results: QuizQuestionResultDto[];
  createdAt: Date;
  updatedAt: Date;
}

const quizAttemptSchema = new Schema<QuizAttemptDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    quizRef: { type: Schema.Types.ObjectId, ref: "Quiz", required: true, index: true },
    videoId: { type: String, required: true, index: true },
    score: { type: Number, required: true, min: 0 },
    totalQuestions: { type: Number, required: true, min: 1 },
    accuracyPercent: { type: Number, required: true, min: 0, max: 100 },
    weakTopics: { type: [String], default: [] },
    results: { type: Schema.Types.Mixed, default: [] }
  },
  { timestamps: true, collection: "quizAttempts" }
);

quizAttemptSchema.index({ ownerId: 1, videoId: 1, createdAt: -1 });

export const QuizAttemptModel: Model<QuizAttemptDocument> = model<QuizAttemptDocument>(
  "QuizAttempt",
  quizAttemptSchema
);
