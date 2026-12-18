import {
  getEffectivePlanQuotas,
  isQuotaExceeded,
  type QuotaFeatureKey,
  type UsageSummaryDto
} from "@learntube/shared";
import { AppError } from "../lib/errors";
import {
  FlashcardSetModel,
  MessageModel,
  QuizModel,
  SummaryModel,
  TranscriptModel,
  UsageLogModel,
  VideoModel,
  type SubscriptionDocument
} from "../models";

export function getCurrentBillingMonthWindow(now = new Date()): {
  periodStart: Date;
  periodEnd: Date;
} {
  const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
  const periodEnd = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0)
  );
  return { periodStart, periodEnd };
}

export async function getUserUsageSummary(
  userId: string,
  subscription: Pick<SubscriptionDocument, "plan" | "status">
): Promise<UsageSummaryDto> {
  const { periodStart, periodEnd } = getCurrentBillingMonthWindow();
  const quotas = getEffectivePlanQuotas(subscription.plan, subscription.status);

  const [videos, transcripts, summaries, askAiQuestions, flashcardSets, quizzes, costAgg] =
    await Promise.all([
      VideoModel.countDocuments({ ownerId: userId, createdAt: { $gte: periodStart } }),
      TranscriptModel.countDocuments({ ownerId: userId, createdAt: { $gte: periodStart } }),
      SummaryModel.countDocuments({ ownerId: userId, createdAt: { $gte: periodStart } }),
      MessageModel.countDocuments({
        ownerId: userId,
        role: "user",
        createdAt: { $gte: periodStart }
      }),
      FlashcardSetModel.countDocuments({ ownerId: userId, createdAt: { $gte: periodStart } }),
      QuizModel.countDocuments({ ownerId: userId, createdAt: { $gte: periodStart } }),
      UsageLogModel.aggregate<{ _id: null; totalCost: number }>([
        { $match: { userId, createdAt: { $gte: periodStart } } },
        { $group: { _id: null, totalCost: { $sum: "$estimatedCostUsd" } } }
      ])
    ]);

  const breakdown = (used: number, limit: number) => ({
    used,
    limit,
    remaining: Math.max(0, limit - used)
  });

  return {
    plan: subscription.plan,
    status: subscription.status,
    periodStart: periodStart.toISOString(),
    periodEnd: periodEnd.toISOString(),
    features: {
      videos: breakdown(videos, quotas.videos),
      transcripts: breakdown(transcripts, quotas.transcripts),
      summaries: breakdown(summaries, quotas.summaries),
      askAiQuestions: breakdown(askAiQuestions, quotas.askAiQuestions),
      flashcardSets: breakdown(flashcardSets, quotas.flashcardSets),
      quizzes: breakdown(quizzes, quotas.quizzes)
    },
    estimatedMonthlyCostUsd: Number((costAgg[0]?.totalCost ?? 0).toFixed(4))
  };
}

/**
 * Enforces server-side monthly quota for a specific feature, throwing 429 QUOTA_EXCEEDED
 * when the authenticated user reaches their plan limit.
 */
export async function enforceFeatureQuota(
  userId: string,
  subscription: Pick<SubscriptionDocument, "plan" | "status">,
  feature: QuotaFeatureKey
): Promise<void> {
  const { periodStart } = getCurrentBillingMonthWindow();
  const quotas = getEffectivePlanQuotas(subscription.plan, subscription.status);
  const limit = quotas[feature];

  let used = 0;
  switch (feature) {
    case "videos":
      used = await VideoModel.countDocuments({ ownerId: userId, createdAt: { $gte: periodStart } });
      break;
    case "transcripts":
      used = await TranscriptModel.countDocuments({
        ownerId: userId,
        createdAt: { $gte: periodStart }
      });
      break;
    case "summaries":
      used = await SummaryModel.countDocuments({
        ownerId: userId,
        createdAt: { $gte: periodStart }
      });
      break;
    case "askAiQuestions":
      used = await MessageModel.countDocuments({
        ownerId: userId,
        role: "user",
        createdAt: { $gte: periodStart }
      });
      break;
    case "flashcardSets":
      used = await FlashcardSetModel.countDocuments({
        ownerId: userId,
        createdAt: { $gte: periodStart }
      });
      break;
    case "quizzes":
      used = await QuizModel.countDocuments({ ownerId: userId, createdAt: { $gte: periodStart } });
      break;
  }

  if (isQuotaExceeded(used, limit)) {
    throw new AppError(
      429,
      "QUOTA_EXCEEDED",
      `Monthly ${feature} quota (${used}/${limit}) reached on your ${subscription.plan.toUpperCase()} plan. Upgrade to Pro for higher limits.`
    );
  }
}
