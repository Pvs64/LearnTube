import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface FlashcardSetDocument extends Document {
  ownerId: Types.ObjectId;
  transcriptRef: Types.ObjectId;
  videoRef: Types.ObjectId;
  videoId: string;
  language: "english" | "hinglish";
  topics: string[];
  isSaved: boolean;
  modelUsed: string;
  createdAt: Date;
  updatedAt: Date;
}

const flashcardSetSchema = new Schema<FlashcardSetDocument>(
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
    topics: { type: [String], default: [] },
    isSaved: { type: Boolean, default: false, index: true },
    modelUsed: { type: String, default: "gpt-4o-mini" }
  },
  { timestamps: true, collection: "flashcardSets" }
);

flashcardSetSchema.index({ ownerId: 1, videoId: 1, language: 1 }, { unique: true });

export const FlashcardSetModel: Model<FlashcardSetDocument> = model<FlashcardSetDocument>(
  "FlashcardSet",
  flashcardSetSchema
);
