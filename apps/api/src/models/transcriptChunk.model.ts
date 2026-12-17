import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface TranscriptChunkDocument extends Document {
  ownerId: Types.ObjectId;
  transcriptRef: Types.ObjectId;
  videoRef: Types.ObjectId;
  videoId: string;
  chunkIndex: number;
  startSeconds: number;
  endSeconds: number;
  text: string;
  topicHint?: string;
  tokenEstimate: number;
  embedding?: number[];
  createdAt: Date;
  updatedAt: Date;
}

const transcriptChunkSchema = new Schema<TranscriptChunkDocument>(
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
    chunkIndex: { type: Number, required: true },
    startSeconds: { type: Number, required: true },
    endSeconds: { type: Number, required: true },
    text: { type: String, required: true },
    topicHint: { type: String },
    tokenEstimate: { type: Number, required: true, min: 1 },
    embedding: { type: [Number], default: undefined }
  },
  { timestamps: true, collection: "transcriptChunks" }
);

transcriptChunkSchema.index({ transcriptRef: 1, chunkIndex: 1 }, { unique: true });

export const TranscriptChunkModel: Model<TranscriptChunkDocument> =
  model<TranscriptChunkDocument>("TranscriptChunk", transcriptChunkSchema);
