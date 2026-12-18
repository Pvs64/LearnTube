import type { ApiSuccessResponse, UsageSummaryDto } from "@learntube/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { AppError } from "../lib/errors";
import type { SubscriptionDocument } from "../models";
import { getUserUsageSummary } from "../services/usageQuota.service";

export interface UsageRouterDeps {
  getUsageHandler?: (
    userId: string,
    subscription: Pick<SubscriptionDocument, "plan" | "status">
  ) => Promise<UsageSummaryDto>;
}

export function createUsageRouter(deps: UsageRouterDeps = {}): Router {
  const router = Router();
  const getUsage = deps.getUsageHandler ?? getUserUsageSummary;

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

  return router;
}
