import type { QuizDifficultyFilter, QuizQuestionDto } from "@learntube/shared";
import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface QuizDocument extends Document {
  ownerId: Types.ObjectId;
  transcriptRef: Types.ObjectId;
  videoRef: Types.ObjectId;
  videoId: string;
  language: "english" | "hinglish";
  difficulty: QuizDifficultyFilter;
  topicFilter?: string;
  topics: string[];
  questions: QuizQuestionDto[];
  isSaved: boolean;
  modelUsed: string;
  createdAt: Date;
  updatedAt: Date;
}

const quizQuestionSchema = new Schema<QuizQuestionDto>(
  {
    index: { type: Number, required: true },
    question: { type: String, required: true },
    options: { type: [String], required: true },
    correctOptionIndex: { type: Number, required: true },
    explanation: { type: String, required: true },
    topic: { type: String, required: true },
    difficulty: {
      type: String,
      enum: ["easy", "medium", "hard"],
      default: "medium"
    },
    sourceTimestampSeconds: { type: Number }
  },
  { _id: false }
);

const quizSchema = new Schema<QuizDocument>(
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
    language: {
      type: String,
      enum: ["english", "hinglish"],
      required: true
    },
    difficulty: {
      type: String,
      enum: ["easy", "medium", "hard", "mixed"],
      default: "mixed"
    },
    topicFilter: { type: String },
    topics: { type: [String], default: [] },
    questions: { type: [quizQuestionSchema], default: [] },
    isSaved: { type: Boolean, default: false, index: true },
    modelUsed: { type: String, default: "gpt-4o-mini" }
  },
  { timestamps: true, collection: "quizzes" }
);

quizSchema.index({ ownerId: 1, videoId: 1, createdAt: -1 });

export const QuizModel: Model<QuizDocument> = model<QuizDocument>("Quiz", quizSchema);
