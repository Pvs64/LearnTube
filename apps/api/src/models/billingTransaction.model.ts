import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface BillingTransactionDocument extends Document {
  userId: Types.ObjectId;
  subscriptionRef: Types.ObjectId;
  provider: "razorpay" | "stripe";
  providerEventId: string;
  eventType: string;
  amountCents: number;
  currency: string;
  status: "paid" | "failed" | "refunded" | "pending";
  invoiceUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

const billingTransactionSchema = new Schema<BillingTransactionDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    subscriptionRef: {
      type: Schema.Types.ObjectId,
      ref: "Subscription",
      required: true,
      index: true
    },
    provider: { type: String, enum: ["razorpay", "stripe"], required: true },
    providerEventId: { type: String, required: true, unique: true, index: true },
    eventType: { type: String, required: true },
    amountCents: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "USD" },
    status: {
      type: String,
      enum: ["paid", "failed", "refunded", "pending"],
      required: true
    },
    invoiceUrl: { type: String }
  },
  { timestamps: true, collection: "billingTransactions" }
);

export const BillingTransactionModel: Model<BillingTransactionDocument> =
  model<BillingTransactionDocument>("BillingTransaction", billingTransactionSchema);
