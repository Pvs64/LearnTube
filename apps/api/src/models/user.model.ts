import { type Document, type Model, Schema, model } from "mongoose";

export interface UserDocument extends Document {
  clerkId: string;
  email: string;
  fullName?: string;
  avatarUrl?: string;
  preferences: {
    outputLanguage: "english" | "hinglish";
    theme: "dark" | "light";
  };
  learningGoals: {
    dailyVideosTarget: number;
    dailyCardsTarget: number;
    weeklyQuizzesTarget: number;
    remindersEnabled: boolean;
  };
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDocument>(
  {
    clerkId: { type: String, required: true, unique: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    fullName: { type: String, trim: true },
    avatarUrl: { type: String, trim: true },
    preferences: {
      outputLanguage: {
        type: String,
        enum: ["english", "hinglish"],
        default: "english"
      },
      theme: {
        type: String,
        enum: ["dark", "light"],
        default: "dark"
      }
    },
    learningGoals: {
      dailyVideosTarget: { type: Number, default: 2 },
      dailyCardsTarget: { type: Number, default: 20 },
      weeklyQuizzesTarget: { type: Number, default: 5 },
      remindersEnabled: { type: Boolean, default: true }
    }
  },
  { timestamps: true, collection: "users" }
);

export const UserModel: Model<UserDocument> = model<UserDocument>("User", userSchema);
