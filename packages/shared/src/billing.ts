import { z } from "zod";
import { subscriptionPlanSchema, subscriptionStatusSchema } from "./schemas";

export const paymentProviderSchema = z.enum(["stripe", "razorpay"]);
export const billingIntervalSchema = z.enum(["monthly", "annual"]);

export const createCheckoutSchema = z.object({
  provider: paymentProviderSchema,
  interval: billingIntervalSchema,
  successUrl: z.string().url().optional(),
  cancelUrl: z.string().url().optional()
});

export type PaymentProvider = z.infer<typeof paymentProviderSchema>;
export type BillingInterval = z.infer<typeof billingIntervalSchema>;
export type SubscriptionPlan = z.infer<typeof subscriptionPlanSchema>;
export type SubscriptionStatus = z.infer<typeof subscriptionStatusSchema>;
export type CreateCheckoutInput = z.infer<typeof createCheckoutSchema>;

export type QuotaFeatureKey =
  | "videos"
  | "transcripts"
  | "summaries"
  | "askAiQuestions"
  | "flashcardSets"
  | "quizzes";

export interface PlanQuotaLimits {
  videos: number;
  transcripts: number;
  summaries: number;
  askAiQuestions: number;
  flashcardSets: number;
  quizzes: number;
  allowDetailedSummaries: boolean;
  maxFolders: number;
}

export const PLAN_QUOTAS: Record<SubscriptionPlan, PlanQuotaLimits> = {
  free: {
    videos: 5,
    transcripts: 5,
    summaries: 8,
    askAiQuestions: 25,
    flashcardSets: 5,
    quizzes: 5,
    allowDetailedSummaries: false,
    maxFolders: 3
  },
  pro: {
    videos: 200,
    transcripts: 200,
    summaries: 500,
    askAiQuestions: 1500,
    flashcardSets: 300,
    quizzes: 300,
    allowDetailedSummaries: true,
    maxFolders: 100
  }
};

export interface UsageFeatureBreakdown {
  used: number;
  limit: number;
  remaining: number;
}

export interface UsageSummaryDto {
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  periodStart: string;
  periodEnd: string;
  features: Record<QuotaFeatureKey, UsageFeatureBreakdown>;
  estimatedMonthlyCostUsd: number;
}

export interface SubscriptionStatusDto {
  id: string;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  provider?: PaymentProvider;
  billingInterval?: BillingInterval;
  cancelAtPeriodEnd: boolean;
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
  quotas: PlanQuotaLimits;
  updatedAt: string;
}

export interface CheckoutSessionDto {
  sessionId: string;
  provider: PaymentProvider;
  interval: BillingInterval;
  checkoutUrl: string;
  amountLabel: string;
}

export interface BillingHistoryEntryDto {
  id: string;
  provider: PaymentProvider;
  eventType: string;
  amountCents: number;
  currency: string;
  status: "paid" | "failed" | "refunded" | "pending";
  invoiceUrl?: string;
  createdAt: string;
}

/**
 * Resolves effective quotas, falling back to Free limits when a Pro subscription is expired or past_due.
 */
export function getEffectivePlanQuotas(
  plan: SubscriptionPlan,
  status: SubscriptionStatus
): PlanQuotaLimits {
  if (plan === "pro" && (status === "active" || status === "trialing")) {
    return PLAN_QUOTAS.pro;
  }
  return PLAN_QUOTAS.free;
}

export function isQuotaExceeded(used: number, limit: number): boolean {
  return used >= limit;
}
