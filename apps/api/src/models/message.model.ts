import type { CitationDto, ExplanationStyle } from "@learntube/shared";
import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface MessageDocument extends Document {
  ownerId: Types.ObjectId;
  conversationRef: Types.ObjectId;
  videoId: string;
  role: "user" | "assistant";
  content: string;
  language: "english" | "hinglish";
  style?: ExplanationStyle;
  citations: CitationDto[];
  groundedInVideo: boolean;
  beyondVideoScopeNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

const citationSchema = new Schema<CitationDto>(
  {
    chunkIndex: { type: Number, required: true },
    startSeconds: { type: Number, required: true },
    endSeconds: { type: Number, required: true },
    excerpt: { type: String, required: true }
  },
  { _id: false }
);

const messageSchema = new Schema<MessageDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    conversationRef: {
      type: Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
      index: true
    },
    videoId: { type: String, required: true, index: true },
    role: {
      type: String,
      enum: ["user", "assistant"],
      required: true
    },
    content: { type: String, required: true },
    language: {
      type: String,
      enum: ["english", "hinglish"],
      default: "english"
    },
    style: {
      type: String,
      enum: ["simple", "detailed", "examples"]
    },
    citations: { type: [citationSchema], default: [] },
    groundedInVideo: { type: Boolean, default: true },
    beyondVideoScopeNote: { type: String }
  },
  { timestamps: true, collection: "messages" }
);

messageSchema.index({ conversationRef: 1, createdAt: 1 });

export const MessageModel: Model<MessageDocument> = model<MessageDocument>(
  "Message",
  messageSchema
);
