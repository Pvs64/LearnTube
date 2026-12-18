import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface VideoDocument extends Document {
  ownerId: Types.ObjectId;
  videoId: string;
  url: string;
  title: string;
  channelName?: string;
  thumbnailUrl: string;
  isShorts: boolean;
  lastViewedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const videoSchema = new Schema<VideoDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    videoId: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    channelName: { type: String, trim: true },
    thumbnailUrl: { type: String, required: true, trim: true },
    isShorts: { type: Boolean, default: false },
    lastViewedAt: { type: Date, default: () => new Date(), index: true }
  },
  { timestamps: true, collection: "videos" }
);

// Each user owns at most one record per YouTube videoId.
videoSchema.index({ ownerId: 1, videoId: 1 }, { unique: true });

export const VideoModel: Model<VideoDocument> = model<VideoDocument>("Video", videoSchema);
