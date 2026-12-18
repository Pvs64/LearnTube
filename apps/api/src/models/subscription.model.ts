import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface SubscriptionDocument extends Document {
  userId: Types.ObjectId;
  plan: "free" | "pro";
  status: "active" | "trialing" | "past_due" | "canceled" | "expired";
  provider?: "razorpay" | "stripe";
  billingInterval?: "monthly" | "annual";
  providerCustomerId?: string;
  providerSubscriptionId?: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodStart?: Date;
  currentPeriodEnd?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const subscriptionSchema = new Schema<SubscriptionDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
    plan: { type: String, enum: ["free", "pro"], default: "free", required: true },
    status: {
      type: String,
      enum: ["active", "trialing", "past_due", "canceled", "expired"],
      default: "active",
      required: true
    },
    provider: { type: String, enum: ["razorpay", "stripe"] },
    billingInterval: { type: String, enum: ["monthly", "annual"] },
    providerCustomerId: { type: String },
    providerSubscriptionId: { type: String, index: true },
    cancelAtPeriodEnd: { type: Boolean, default: false },
    currentPeriodStart: { type: Date },
    currentPeriodEnd: { type: Date }
  },
  { timestamps: true, collection: "subscriptions" }
);

export const SubscriptionModel: Model<SubscriptionDocument> = model<SubscriptionDocument>(
  "Subscription",
  subscriptionSchema
);
