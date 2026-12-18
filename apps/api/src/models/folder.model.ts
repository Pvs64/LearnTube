import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface FolderDocument extends Document {
  ownerId: Types.ObjectId;
  name: string;
  color?: string;
  createdAt: Date;
  updatedAt: Date;
}

const folderSchema = new Schema<FolderDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true },
    color: { type: String, trim: true }
  },
  { timestamps: true, collection: "folders" }
);

folderSchema.index({ ownerId: 1, name: 1 }, { unique: true });

export const FolderModel: Model<FolderDocument> = model<FolderDocument>("Folder", folderSchema);
