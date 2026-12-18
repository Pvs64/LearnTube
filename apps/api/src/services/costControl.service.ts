import type { OutputLanguage, SubscriptionPlan } from "@learntube/shared";
import { UsageLogModel } from "../models";
import { getCurrentBillingMonthWindow } from "./usageQuota.service";

export interface CostMetricsSummary {
  periodStart: string;
  periodEnd: string;
  totalEstimatedCostUsd: number;
  costPerSummaryUsd: number;
  costPerAskAiQuestionUsd: number;
  costPerQuizGenerationUsd: number;
  costPerFlashcardSetUsd: number;
  costPerTranslationUsd: number;
  totalOperations: number;
  breakdownByFeature: Record<string, { operations: number; units: number; costUsd: number }>;
}

/**
 * Selects the most cost-effective AI model for a given task, input size, and plan.
 */
export function selectCostEffectiveModel(options: {
  task: "translation" | "summary" | "notes" | "ask_ai" | "flashcards" | "quiz";
  estimatedInputTokens: number;
  plan: SubscriptionPlan;
  language?: OutputLanguage;
}): string {
  // Use fast, economical mini model by default; reserve flagship model for very dense Pro synthesis if enabled.
  if (options.plan === "pro" && options.task === "summary" && options.estimatedInputTokens > 12_000) {
    return "gpt-4o-mini";
  }
  return "gpt-4o-mini";
}

/**
 * Computes unit-economics cost metrics for a user over the current billing month.
 */
export async function getUserCostMetrics(userId: string): Promise<CostMetricsSummary> {
  const { periodStart, periodEnd } = getCurrentBillingMonthWindow();
  const logs = await UsageLogModel.find({
    userId,
    createdAt: { $gte: periodStart }
  });

  const breakdown: Record<string, { operations: number; units: number; costUsd: number }> = {};
  let totalCost = 0;

  for (const log of logs) {
    totalCost += log.estimatedCostUsd;
    const entry = breakdown[log.feature] ?? { operations: 0, units: 0, costUsd: 0 };
    entry.operations += 1;
    entry.units += log.units;
    entry.costUsd = Number((entry.costUsd + log.estimatedCostUsd).toFixed(6));
    breakdown[log.feature] = entry;
  }

  const avgCost = (feature: string): number => {
    const entry = breakdown[feature];
    if (!entry || entry.operations === 0) return 0;
    return Number((entry.costUsd / entry.operations).toFixed(6));
  };

  return {
    periodStart: periodStart.toISOString(),
    periodEnd: periodEnd.toISOString(),
    totalEstimatedCostUsd: Number(totalCost.toFixed(6)),
    costPerSummaryUsd: avgCost("summary"),
    costPerAskAiQuestionUsd: avgCost("ask_ai"),
    costPerQuizGenerationUsd: avgCost("quiz"),
    costPerFlashcardSetUsd: avgCost("flashcards"),
    costPerTranslationUsd: avgCost("translation"),
    totalOperations: logs.length,
    breakdownByFeature: breakdown
  };
}
