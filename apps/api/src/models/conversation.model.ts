import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface ConversationDocument extends Document {
  ownerId: Types.ObjectId;
  videoRef: Types.ObjectId;
  videoId: string;
  title: string;
  language: "english" | "hinglish";
  messageCount: number;
  lastMessageAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const conversationSchema = new Schema<ConversationDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    videoRef: { type: Schema.Types.ObjectId, ref: "Video", required: true, index: true },
    videoId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true },
    language: {
      type: String,
      enum: ["english", "hinglish"],
      default: "english"
    },
    messageCount: { type: Number, default: 0, min: 0 },
    lastMessageAt: { type: Date, default: () => new Date(), index: true }
  },
  { timestamps: true, collection: "conversations" }
);

conversationSchema.index({ ownerId: 1, videoId: 1, lastMessageAt: -1 });

export const ConversationModel: Model<ConversationDocument> = model<ConversationDocument>(
  "Conversation",
  conversationSchema
);
