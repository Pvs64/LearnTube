import type { ApiSuccessResponse, UsageSummaryDto } from "@learntube/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { AppError } from "../lib/errors";
import type { SubscriptionDocument } from "../models";
import { getUserCostMetrics, type CostMetricsSummary } from "../services/costControl.service";
import { getUserUsageSummary } from "../services/usageQuota.service";

export interface UsageRouterDeps {
  getUsageHandler?: (
    userId: string,
    subscription: Pick<SubscriptionDocument, "plan" | "status">
  ) => Promise<UsageSummaryDto>;
  getCostsHandler?: (userId: string) => Promise<CostMetricsSummary>;
}

export function createUsageRouter(deps: UsageRouterDeps = {}): Router {
  const router = Router();
  const getUsage = deps.getUsageHandler ?? getUserUsageSummary;
  const getCosts = deps.getCostsHandler ?? getUserCostMetrics;

  router.get(
    "/",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<UsageSummaryDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const summary = await getUsage(req.auth.userId, req.auth.subscription);
        res.json({ success: true, data: summary });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/costs",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<CostMetricsSummary>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const costs = await getCosts(req.auth.userId);
        res.json({ success: true, data: costs });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
