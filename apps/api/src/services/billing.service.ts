import { createHmac, timingSafeEqual } from "node:crypto";
import {
  getEffectivePlanQuotas,
  type BillingHistoryEntryDto,
  type BillingInterval,
  type CheckoutSessionDto,
  type PaymentProvider,
  type SubscriptionStatusDto
} from "@learntube/shared";
import type { ApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import {
  AuditEventModel,
  BillingTransactionModel,
  SubscriptionModel,
  type SubscriptionDocument
} from "../models";

function safeHexCompare(expectedHex: string, actualHex: string): boolean {
  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const actualBuf = Buffer.from(actualHex, "utf8");
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * Verifies a Stripe `Stripe-Signature` webhook header against the raw request body.
 */
export function verifyStripeWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  webhookSecret: string,
  toleranceSeconds = 300
): boolean {
  if (!signatureHeader || !webhookSecret) return false;

  const parts = signatureHeader.split(",").map((p) => p.trim());
  const timestampPart = parts.find((p) => p.startsWith("t="));
  const v1Parts = parts.filter((p) => p.startsWith("v1="));
  if (!timestampPart || v1Parts.length === 0) return false;

  const timestamp = Number(timestampPart.slice(2));
  if (!Number.isFinite(timestamp)) return false;

  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - timestamp);
  if (ageSeconds > toleranceSeconds) return false;

  const payload = typeof rawBody === "string" ? rawBody : rawBody.toString("utf8");
  const signedPayload = `${timestamp}.${payload}`;
  const expectedSig = createHmac("sha256", webhookSecret).update(signedPayload).digest("hex");

  return v1Parts.some((entry) => safeHexCompare(expectedSig, entry.slice(3)));
}

/**
 * Verifies a Razorpay `x-razorpay-signature` webhook header against the raw request body.
 */
export function verifyRazorpayWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  webhookSecret: string
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const payload = typeof rawBody === "string" ? rawBody : rawBody.toString("utf8");
  const expectedSig = createHmac("sha256", webhookSecret).update(payload).digest("hex");
  return safeHexCompare(expectedSig, signatureHeader.trim());
}

export interface PaymentGateway {
  createCheckoutSession(input: {
    userId: string;
    email: string;
    provider: PaymentProvider;
    interval: BillingInterval;
    successUrl: string;
    cancelUrl: string;
  }): Promise<CheckoutSessionDto>;
}

export function createPaymentGateway(env: ApiEnv): PaymentGateway {
  return {
    async createCheckoutSession(input): Promise<CheckoutSessionDto> {
      if (input.provider === "stripe") {
        const priceId =
          input.interval === "annual" ? env.STRIPE_PRICE_ANNUAL : env.STRIPE_PRICE_MONTHLY;
        if (!env.STRIPE_SECRET_KEY || !priceId) {
          throw new AppError(
            503,
            "STRIPE_NOT_CONFIGURED",
            "Stripe checkout is not configured on this server."
          );
        }

        const params = new URLSearchParams({
          mode: "subscription",
          "line_items[0][price]": priceId,
          "line_items[0][quantity]": "1",
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
          customer_email: input.email,
          client_reference_id: input.userId,
          "metadata[userId]": input.userId,
          "metadata[interval]": input.interval
        });

        const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
            "Content-Type": "application/x-www-form-urlencoded"
          },
          body: params.toString()
        });

        if (!res.ok) {
          throw new AppError(502, "STRIPE_ERROR", `Stripe checkout failed (${res.status})`);
        }

        const session = (await res.json()) as { id: string; url: string };
        return {
          sessionId: session.id,
          provider: "stripe",
          interval: input.interval,
          checkoutUrl: session.url,
          amountLabel: input.interval === "annual" ? "$79/year" : "$9/month"
        };
      }

      // Razorpay hosted subscription link
      const planId =
        input.interval === "annual" ? env.RAZORPAY_PLAN_ANNUAL : env.RAZORPAY_PLAN_MONTHLY;
      if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET || !planId) {
        throw new AppError(
          503,
          "RAZORPAY_NOT_CONFIGURED",
          "Razorpay checkout is not configured on this server."
        );
      }

      const authHeader = Buffer.from(
        `${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`
      ).toString("base64");

      const res = await fetch("https://api.razorpay.com/v1/subscriptions", {
        method: "POST",
        headers: {
          Authorization: `Basic ${authHeader}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          plan_id: planId,
          total_count: input.interval === "annual" ? 5 : 12,
          customer_notify: 1,
          notes: {
            userId: input.userId,
            interval: input.interval
          }
        })
      });

      if (!res.ok) {
        throw new AppError(502, "RAZORPAY_ERROR", `Razorpay subscription creation failed (${res.status})`);
      }

      const sub = (await res.json()) as { id: string; short_url: string };
      return {
        sessionId: sub.id,
        provider: "razorpay",
        interval: input.interval,
        checkoutUrl: sub.short_url,
        amountLabel: input.interval === "annual" ? "₹4,999/year" : "₹499/month"
      };
    }
  };
}

export function mapSubscriptionToStatusDto(sub: SubscriptionDocument): SubscriptionStatusDto {
  return {
    id: String(sub._id),
    plan: sub.plan,
    status: sub.status,
    provider: sub.provider,
    billingInterval: sub.billingInterval,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    currentPeriodStart: sub.currentPeriodStart?.toISOString(),
    currentPeriodEnd: sub.currentPeriodEnd?.toISOString(),
    quotas: getEffectivePlanQuotas(sub.plan, sub.status),
    updatedAt: sub.updatedAt.toISOString()
  };
}

export async function getOrSyncSubscriptionStatus(userId: string): Promise<SubscriptionStatusDto> {
  let sub = await SubscriptionModel.findOne({ userId });
  if (!sub) {
    sub = await SubscriptionModel.create({
      userId,
      plan: "free",
      status: "active",
      cancelAtPeriodEnd: false
    });
  }

  // Handle expiry automatically if period has ended.
  if (
    sub.plan === "pro" &&
    sub.currentPeriodEnd &&
    sub.currentPeriodEnd.getTime() < Date.now() &&
    (sub.cancelAtPeriodEnd || sub.status === "past_due")
  ) {
    sub.plan = "free";
    sub.status = "expired";
    sub.cancelAtPeriodEnd = false;
    await sub.save();
  }

  return mapSubscriptionToStatusDto(sub);
}

export async function cancelUserSubscription(userId: string): Promise<SubscriptionStatusDto> {
  const sub = await SubscriptionModel.findOne({ userId });
  if (!sub) {
    throw AppError.notFound("Subscription record not found");
  }
  if (sub.plan !== "pro") {
    throw AppError.badRequest("Only active Pro subscriptions can be canceled");
  }

  sub.cancelAtPeriodEnd = true;
  sub.status = "canceled";
  await sub.save();

  await AuditEventModel.create({
    userId,
    actor: userId,
    action: "subscription.canceled",
    resourceType: "subscription",
    resourceId: String(sub._id)
  });

  return mapSubscriptionToStatusDto(sub);
}

export async function downgradeUserToFree(userId: string): Promise<SubscriptionStatusDto> {
  const sub = await SubscriptionModel.findOneAndUpdate(
    { userId },
    {
      $set: {
        plan: "free",
        status: "active",
        cancelAtPeriodEnd: false,
        billingInterval: undefined
      }
    },
    { new: true, upsert: true }
  );

  await AuditEventModel.create({
    userId,
    actor: userId,
    action: "subscription.downgraded_to_free",
    resourceType: "subscription",
    resourceId: String(sub._id)
  });

  return mapSubscriptionToStatusDto(sub);
}

export async function getUserBillingHistory(userId: string): Promise<BillingHistoryEntryDto[]> {
  const records = await BillingTransactionModel.find({ userId })
    .sort({ createdAt: -1 })
    .limit(25);

  return records.map((r) => ({
    id: String(r._id),
    provider: r.provider,
    eventType: r.eventType,
    amountCents: r.amountCents,
    currency: r.currency,
    status: r.status,
    invoiceUrl: r.invoiceUrl,
    createdAt: r.createdAt.toISOString()
  }));
}

export async function applyVerifiedBillingWebhookEvent(input: {
  provider: PaymentProvider;
  providerEventId: string;
  eventType: string;
  userId?: string;
  providerSubscriptionId?: string;
  interval?: BillingInterval;
  amountCents?: number;
  currency?: string;
  invoiceUrl?: string;
}): Promise<{ processed: boolean; action: string }> {
  const existingTx = await BillingTransactionModel.findOne({
    providerEventId: input.providerEventId
  });
  if (existingTx) {
    return { processed: true, action: "duplicate_ignored" };
  }

  const sub = input.userId
    ? await SubscriptionModel.findOne({ userId: input.userId })
    : input.providerSubscriptionId
      ? await SubscriptionModel.findOne({ providerSubscriptionId: input.providerSubscriptionId })
      : null;

  if (!sub) {
    return { processed: false, action: "subscription_not_found" };
  }

  const now = new Date();
  const nextMonth = new Date(now);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + (input.interval === "annual" ? 12 : 1));

  let txStatus: "paid" | "failed" | "refunded" | "pending" = "pending";
  let action = "ignored";

  if (
    input.eventType === "checkout.session.completed" ||
    input.eventType === "invoice.payment_succeeded" ||
    input.eventType === "subscription.activated" ||
    input.eventType === "subscription.charged"
  ) {
    sub.plan = "pro";
    sub.status = "active";
    sub.provider = input.provider;
    if (input.interval) sub.billingInterval = input.interval;
    if (input.providerSubscriptionId) sub.providerSubscriptionId = input.providerSubscriptionId;
    sub.cancelAtPeriodEnd = false;
    sub.currentPeriodStart = now;
    sub.currentPeriodEnd = nextMonth;
    await sub.save();

    txStatus = "paid";
    action = "pro_activated";
  } else if (
    input.eventType === "invoice.payment_failed" ||
    input.eventType === "payment.failed"
  ) {
    sub.status = "past_due";
    await sub.save();
    txStatus = "failed";
    action = "marked_past_due";
  } else if (
    input.eventType === "customer.subscription.deleted" ||
    input.eventType === "subscription.cancelled" ||
    input.eventType === "subscription.halted"
  ) {
    sub.plan = "free";
    sub.status = "canceled";
    sub.cancelAtPeriodEnd = false;
    await sub.save();
    txStatus = "refunded";
    action = "downgraded_on_cancel";
  }

  await BillingTransactionModel.create({
    userId: sub.userId,
    subscriptionRef: sub._id,
    provider: input.provider,
    providerEventId: input.providerEventId,
    eventType: input.eventType,
    amountCents: input.amountCents ?? 0,
    currency: input.currency ?? "USD",
    status: txStatus,
    invoiceUrl: input.invoiceUrl
  });

  await AuditEventModel.create({
    userId: sub.userId,
    actor: `webhook:${input.provider}`,
    action: `billing.${action}`,
    resourceType: "subscription",
    resourceId: String(sub._id),
    metadata: { eventType: input.eventType, providerEventId: input.providerEventId }
  });

  return { processed: true, action };
}
