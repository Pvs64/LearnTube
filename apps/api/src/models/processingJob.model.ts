import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface ProcessingJobDocument extends Document {
  jobId: string;
  userId: Types.ObjectId;
  videoRef?: Types.ObjectId;
  videoId?: string;
  type:
    | "audio_transcription"
    | "transcript_translation"
    | "summary_generation"
    | "embedding_generation"
    | "flashcard_generation"
    | "quiz_generation"
    | "export_generation";
  status: "queued" | "processing" | "completed" | "failed";
  attempts: number;
  progressPercent: number;
  payload?: Record<string, unknown>;
  error?: string;
  createdAt: Date;
  updatedAt: Date;
}

const processingJobSchema = new Schema<ProcessingJobDocument>(
  {
    jobId: { type: String, required: true, unique: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    videoRef: { type: Schema.Types.ObjectId, ref: "Video", index: true },
    videoId: { type: String, index: true },
    type: {
      type: String,
      enum: [
        "audio_transcription",
        "transcript_translation",
        "summary_generation",
        "embedding_generation",
        "flashcard_generation",
        "quiz_generation",
        "export_generation"
      ],
      required: true
    },
    status: {
      type: String,
      enum: ["queued", "processing", "completed", "failed"],
      default: "queued",
      index: true
    },
    attempts: { type: Number, default: 0, min: 0 },
    progressPercent: { type: Number, default: 0, min: 0, max: 100 },
    payload: { type: Schema.Types.Mixed },
    error: { type: String }
  },
  { timestamps: true, collection: "processingJobs" }
);

export const ProcessingJobModel: Model<ProcessingJobDocument> = model<ProcessingJobDocument>(
  "ProcessingJob",
  processingJobSchema
);
