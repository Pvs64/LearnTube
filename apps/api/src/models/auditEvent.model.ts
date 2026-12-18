import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface AuditEventDocument extends Document {
  userId?: Types.ObjectId;
  actor: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

const auditEventSchema = new Schema<AuditEventDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", index: true },
    actor: { type: String, required: true },
    action: { type: String, required: true, index: true },
    resourceType: { type: String, required: true },
    resourceId: { type: String },
    metadata: { type: Schema.Types.Mixed }
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "auditEvents" }
);

auditEventSchema.index({ userId: 1, createdAt: -1 });

export const AuditEventModel: Model<AuditEventDocument> = model<AuditEventDocument>(
  "AuditEvent",
  auditEventSchema
);
