import type { QuotaFeatureKey } from "@learntube/shared";
import type { NextFunction, Request, Response } from "express";
import type { SubscriptionDocument } from "../models";
import { enforceFeatureQuota } from "../services/usageQuota.service";

export type QuotaChecker = (
  userId: string,
  subscription: Pick<SubscriptionDocument, "plan" | "status">,
  feature: QuotaFeatureKey
) => Promise<void>;

export function createQuotaMiddleware(
  feature: QuotaFeatureKey,
  checker?: QuotaChecker
) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (!req.auth || !checker) {
      next();
      return;
    }

    try {
      await checker(req.auth.userId, req.auth.subscription, feature);
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function resolveDefaultQuotaChecker(
  envNodeEnv: string,
  customChecker?: QuotaChecker
): QuotaChecker | undefined {
  if (customChecker) return customChecker;
  if (envNodeEnv === "test") return undefined;
  return enforceFeatureQuota;
}
