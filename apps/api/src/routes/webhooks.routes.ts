import type { ApiSuccessResponse, BillingInterval } from "@learntube/shared";
import express, { Router, type NextFunction, type Request, type Response } from "express";
import type { ApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import {
  applyVerifiedBillingWebhookEvent,
  verifyRazorpayWebhookSignature,
  verifyStripeWebhookSignature
} from "../services/billing.service";

export interface WebhooksRouterDeps {
  env: ApiEnv;
  applyEventHandler?: typeof applyVerifiedBillingWebhookEvent;
}

export function createWebhooksRouter(deps: WebhooksRouterDeps): Router {
  const router = Router();
  const applyEvent = deps.applyEventHandler ?? applyVerifiedBillingWebhookEvent;

  router.post(
    "/stripe",
    express.raw({ type: "application/json" }),
    async (
      req: Request,
      res: Response<ApiSuccessResponse<{ received: true; action: string }>>,
      next: NextFunction
    ) => {
      try {
        const secret = deps.env.STRIPE_WEBHOOK_SECRET;
        if (!secret) {
          throw new AppError(503, "WEBHOOK_NOT_CONFIGURED", "Stripe webhook secret is not set");
        }

        const rawBody = Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(JSON.stringify(req.body ?? {}), "utf8");
        const signature = req.header("stripe-signature");

        if (!verifyStripeWebhookSignature(rawBody, signature, secret)) {
          throw AppError.unauthorized("Invalid Stripe webhook signature");
        }

        const event = JSON.parse(rawBody.toString("utf8")) as {
          id: string;
          type: string;
          data?: {
            object?: {
              client_reference_id?: string;
              subscription?: string;
              id?: string;
              amount_total?: number;
              amount_paid?: number;
              currency?: string;
              hosted_invoice_url?: string;
              metadata?: { userId?: string; interval?: BillingInterval };
            };
          };
        };

        const obj = event.data?.object ?? {};
        const result = await applyEvent({
          provider: "stripe",
          providerEventId: event.id,
          eventType: event.type,
          userId: obj.metadata?.userId ?? obj.client_reference_id,
          providerSubscriptionId: obj.subscription ?? obj.id,
          interval: obj.metadata?.interval,
          amountCents: obj.amount_total ?? obj.amount_paid ?? 0,
          currency: (obj.currency ?? "usd").toUpperCase(),
          invoiceUrl: obj.hosted_invoice_url
        });

        res.json({
          success: true,
          data: { received: true, action: result.action }
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/razorpay",
    express.raw({ type: "application/json" }),
    async (
      req: Request,
      res: Response<ApiSuccessResponse<{ received: true; action: string }>>,
      next: NextFunction
    ) => {
      try {
        const secret = deps.env.RAZORPAY_WEBHOOK_SECRET;
        if (!secret) {
          throw new AppError(503, "WEBHOOK_NOT_CONFIGURED", "Razorpay webhook secret is not set");
        }

        const rawBody = Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(JSON.stringify(req.body ?? {}), "utf8");
        const signature = req.header("x-razorpay-signature");

        if (!verifyRazorpayWebhookSignature(rawBody, signature, secret)) {
          throw AppError.unauthorized("Invalid Razorpay webhook signature");
        }

        const event = JSON.parse(rawBody.toString("utf8")) as {
          event: string;
          payload?: {
            subscription?: {
              entity?: {
                id?: string;
                notes?: { userId?: string; interval?: BillingInterval };
              };
            };
            payment?: {
              entity?: {
                id?: string;
                amount?: number;
                currency?: string;
              };
            };
          };
        };

        const subEntity = event.payload?.subscription?.entity;
        const payEntity = event.payload?.payment?.entity;
        const eventId =
          payEntity?.id ?? `${event.event}:${subEntity?.id ?? Date.now().toString()}`;

        const result = await applyEvent({
          provider: "razorpay",
          providerEventId: eventId,
          eventType: event.event,
          userId: subEntity?.notes?.userId,
          providerSubscriptionId: subEntity?.id,
          interval: subEntity?.notes?.interval,
          amountCents: payEntity?.amount ?? 0,
          currency: (payEntity?.currency ?? "INR").toUpperCase()
        });

        res.json({
          success: true,
          data: { received: true, action: result.action }
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
