import type { LibraryItemKind } from "@learntube/shared";
import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface LibraryItemDocument extends Document {
  ownerId: Types.ObjectId;
  videoRef: Types.ObjectId;
  videoId: string;
  videoTitle: string;
  thumbnailUrl: string;
  channelName?: string;
  kind: LibraryItemKind;
  title: string;
  resourceId?: string;
  folderRef: Types.ObjectId | null;
  notesSnippet?: string;
  lastAccessedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const libraryItemSchema = new Schema<LibraryItemDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    videoRef: { type: Schema.Types.ObjectId, ref: "Video", required: true, index: true },
    videoId: { type: String, required: true, index: true },
    videoTitle: { type: String, required: true, trim: true },
    thumbnailUrl: { type: String, required: true, trim: true },
    channelName: { type: String, trim: true },
    kind: {
      type: String,
      enum: ["video", "transcript", "summary", "notes", "flashcards", "quiz"],
      required: true,
      index: true
    },
    title: { type: String, required: true, trim: true },
    resourceId: { type: String, trim: true },
    folderRef: {
      type: Schema.Types.ObjectId,
      ref: "Folder",
      default: null,
      index: true
    },
    notesSnippet: { type: String, trim: true },
    lastAccessedAt: { type: Date, default: () => new Date(), index: true }
  },
  { timestamps: true, collection: "libraryItems" }
);

libraryItemSchema.index({ ownerId: 1, videoId: 1, kind: 1 });

export const LibraryItemModel: Model<LibraryItemDocument> = model<LibraryItemDocument>(
  "LibraryItem",
  libraryItemSchema
);
