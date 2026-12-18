import {
  createCheckoutSchema,
  type ApiSuccessResponse,
  type BillingHistoryEntryDto,
  type CheckoutSessionDto,
  type CreateCheckoutInput,
  type SubscriptionStatusDto
} from "@learntube/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import type { ApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import { validateBody } from "../middleware/validate";
import {
  cancelUserSubscription,
  downgradeUserToFree,
  getOrSyncSubscriptionStatus,
  getUserBillingHistory,
  type PaymentGateway
} from "../services/billing.service";

export interface SubscriptionsRouterDeps {
  env: ApiEnv;
  gateway: PaymentGateway;
  getStatusHandler?: (userId: string) => Promise<SubscriptionStatusDto>;
  cancelHandler?: (userId: string) => Promise<SubscriptionStatusDto>;
  downgradeHandler?: (userId: string) => Promise<SubscriptionStatusDto>;
  billingHistoryHandler?: (userId: string) => Promise<BillingHistoryEntryDto[]>;
}

export function createSubscriptionsRouter(deps: SubscriptionsRouterDeps): Router {
  const router = Router();
  const getStatus = deps.getStatusHandler ?? getOrSyncSubscriptionStatus;
  const cancelSub = deps.cancelHandler ?? cancelUserSubscription;
  const downgradeSub = deps.downgradeHandler ?? downgradeUserToFree;
  const getHistory = deps.billingHistoryHandler ?? getUserBillingHistory;

  router.get(
    "/status",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<SubscriptionStatusDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const status = await getStatus(req.auth.userId);
        res.json({ success: true, data: status });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/checkout",
    validateBody(createCheckoutSchema),
    async (
      req: Request,
      res: Response<ApiSuccessResponse<CheckoutSessionDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const input = req.body as CreateCheckoutInput;
        const basePortal = deps.env.WEB_PORTAL_URL.replace(/\/+$/, "");
        const session = await deps.gateway.createCheckoutSession({
          userId: req.auth.userId,
          email: req.auth.user.email,
          provider: input.provider,
          interval: input.interval,
          successUrl: input.successUrl ?? `${basePortal}/?checkout=success`,
          cancelUrl: input.cancelUrl ?? `${basePortal}/?checkout=canceled`
        });

        res.status(201).json({ success: true, data: session });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/cancel",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<SubscriptionStatusDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const status = await cancelSub(req.auth.userId);
        res.json({ success: true, data: status });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/downgrade",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<SubscriptionStatusDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const status = await downgradeSub(req.auth.userId);
        res.json({ success: true, data: status });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/billing-history",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<BillingHistoryEntryDto[]>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const history = await getHistory(req.auth.userId);
        res.json({ success: true, data: history });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
