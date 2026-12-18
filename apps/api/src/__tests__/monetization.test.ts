import { createHmac } from "node:crypto";
import { PLAN_QUOTAS, getEffectivePlanQuotas } from "@learntube/shared";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { parseApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import type { SubscriptionDocument, UserDocument } from "../models";
import {
  verifyRazorpayWebhookSignature,
  verifyStripeWebhookSignature
} from "../services/billing.service";

const webhookTestEnv = parseApiEnv({
  NODE_ENV: "test",
  STRIPE_WEBHOOK_SECRET: "whsec_test_stripe_secret",
  RAZORPAY_WEBHOOK_SECRET: "whsec_test_razorpay_secret"
});

function makeFakeUser(id: string, clerkId: string): UserDocument {
  const now = new Date("2026-12-18T00:00:00.000Z");
  return {
    _id: id,
    clerkId,
    email: `${clerkId}@learntube.dev`,
    preferences: { outputLanguage: "english", theme: "dark" },
    createdAt: now,
    updatedAt: now
  } as unknown as UserDocument;
}

function makeFakeSub(
  userId: string,
  plan: "free" | "pro" = "free",
  status: "active" | "past_due" | "expired" = "active"
): SubscriptionDocument {
  return {
    _id: `sub_${userId}`,
    userId,
    plan,
    status
  } as unknown as SubscriptionDocument;
}

describe("Phase 9 Monetization, Quotas & Payment Webhooks", () => {
  it("falls back to Free quotas when Pro subscription is expired or past_due", () => {
    expect(getEffectivePlanQuotas("pro", "active").askAiQuestions).toBe(
      PLAN_QUOTAS.pro.askAiQuestions
    );
    expect(getEffectivePlanQuotas("pro", "expired").askAiQuestions).toBe(
      PLAN_QUOTAS.free.askAiQuestions
    );
    expect(getEffectivePlanQuotas("pro", "past_due").videos).toBe(PLAN_QUOTAS.free.videos);
  });

  it("verifies Stripe and Razorpay HMAC webhook signatures securely", () => {
    const body = JSON.stringify({ id: "evt_123", type: "checkout.session.completed" });
    const nowSec = Math.floor(Date.now() / 1000);
    const stripeSig = createHmac("sha256", "whsec_test_stripe_secret")
      .update(`${nowSec}.${body}`)
      .digest("hex");

    expect(
      verifyStripeWebhookSignature(body, `t=${nowSec},v1=${stripeSig}`, "whsec_test_stripe_secret")
    ).toBe(true);
    expect(
      verifyStripeWebhookSignature(
        `${body}tampered`,
        `t=${nowSec},v1=${stripeSig}`,
        "whsec_test_stripe_secret"
      )
    ).toBe(false);
    expect(
      verifyStripeWebhookSignature(
        body,
        `t=${nowSec - 1000},v1=${stripeSig}`,
        "whsec_test_stripe_secret",
        300
      )
    ).toBe(false);

    const rzpSig = createHmac("sha256", "whsec_test_razorpay_secret")
      .update(body)
      .digest("hex");
    expect(verifyRazorpayWebhookSignature(body, rzpSig, "whsec_test_razorpay_secret")).toBe(true);
    expect(verifyRazorpayWebhookSignature(body, "forged_sig", "whsec_test_razorpay_secret")).toBe(
      false
    );
  });

  it("rejects forged webhooks with 401 and activates Pro on verified Stripe/Razorpay webhooks", async () => {
    const applySpy = vi.fn(async () => ({ processed: true, action: "pro_activated" }));

    const app = createApp({
      env: webhookTestEnv,
      verifyBearerToken: async () => ({ clerkId: "clerk_a" }),
      syncUser: async () => ({
        user: makeFakeUser("user_a", "clerk_a"),
        subscription: makeFakeSub("user_a", "free")
      }),
      webhooksRouterDeps: {
        applyEventHandler: applySpy
      }
    });

    const stripePayload = JSON.stringify({
      id: "evt_stripe_1",
      type: "checkout.session.completed",
      data: {
        object: {
          client_reference_id: "user_a",
          subscription: "sub_stripe_1",
          amount_total: 900,
          currency: "usd",
          metadata: { userId: "user_a", interval: "monthly" }
        }
      }
    });

    // Reject forged Stripe webhook
    const badStripeRes = await request(app)
      .post("/api/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("Stripe-Signature", "t=12345,v1=deadbeef")
      .send(stripePayload);
    expect(badStripeRes.status).toBe(401);

    // Accept valid signed Stripe webhook
    const ts = Math.floor(Date.now() / 1000);
    const validStripeSig = createHmac("sha256", "whsec_test_stripe_secret")
      .update(`${ts}.${stripePayload}`)
      .digest("hex");

    const okStripeRes = await request(app)
      .post("/api/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("Stripe-Signature", `t=${ts},v1=${validStripeSig}`)
      .send(stripePayload);
    expect(okStripeRes.status).toBe(200);
    expect(okStripeRes.body.data.action).toBe("pro_activated");
    expect(applySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "stripe",
        providerEventId: "evt_stripe_1",
        userId: "user_a",
        interval: "monthly"
      })
    );

    // Razorpay webhook verification
    const rzpPayload = JSON.stringify({
      event: "subscription.charged",
      payload: {
        subscription: {
          entity: {
            id: "sub_rzp_1",
            notes: { userId: "user_a", interval: "annual" }
          }
        },
        payment: {
          entity: { id: "pay_rzp_1", amount: 499900, currency: "INR" }
        }
      }
    });
    const validRzpSig = createHmac("sha256", "whsec_test_razorpay_secret")
      .update(rzpPayload)
      .digest("hex");

    const okRzpRes = await request(app)
      .post("/api/webhooks/razorpay")
      .set("Content-Type", "application/json")
      .set("x-razorpay-signature", validRzpSig)
      .send(rzpPayload);
    expect(okRzpRes.status).toBe(200);
    expect(applySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "razorpay",
        providerEventId: "pay_rzp_1",
        interval: "annual"
      })
    );
  });

  it("enforces server-side quotas and exposes checkout, usage, cancel, and billing history", async () => {
    let currentPlan: "free" | "pro" = "free";
    let currentStatus: "active" | "canceled" = "active";

    const app = createApp({
      env: webhookTestEnv,
      verifyBearerToken: async (token) => {
        if (token === "token-a") return { clerkId: "clerk_a" };
        throw AppError.unauthorized();
      },
      syncUser: async () => ({
        user: makeFakeUser("user_a", "clerk_a"),
        subscription: makeFakeSub("user_a", currentPlan)
      }),
      quotaChecker: async (_userId, sub, feature) => {
        if (sub.plan === "free" && feature === "askAiQuestions") {
          throw new AppError(429, "QUOTA_EXCEEDED", "Monthly askAiQuestions quota reached");
        }
      },
      subscriptionsRouterDeps: {
        gateway: {
          async createCheckoutSession(input) {
            return {
              sessionId: `cs_${input.provider}`,
              provider: input.provider,
              interval: input.interval,
              checkoutUrl: `https://checkout.example.com/${input.provider}/${input.interval}`,
              amountLabel: "$9/month"
            };
          }
        },
        getStatusHandler: async () => ({
          id: "sub_user_a",
          plan: currentPlan,
          status: currentStatus,
          cancelAtPeriodEnd: currentStatus === "canceled",
          quotas: PLAN_QUOTAS[currentPlan],
          updatedAt: new Date().toISOString()
        }),
        cancelHandler: async () => {
          currentStatus = "canceled";
          return {
            id: "sub_user_a",
            plan: currentPlan,
            status: "canceled",
            cancelAtPeriodEnd: true,
            quotas: PLAN_QUOTAS[currentPlan],
            updatedAt: new Date().toISOString()
          };
        },
        billingHistoryHandler: async () => [
          {
            id: "tx_1",
            provider: "stripe",
            eventType: "checkout.session.completed",
            amountCents: 900,
            currency: "USD",
            status: "paid",
            createdAt: new Date().toISOString()
          }
        ]
      },
      usageRouterDeps: {
        getUsageHandler: async (_userId, sub) => ({
          plan: sub.plan,
          status: sub.status,
          periodStart: new Date().toISOString(),
          periodEnd: new Date().toISOString(),
          features: {
            videos: { used: 2, limit: PLAN_QUOTAS[sub.plan].videos, remaining: 3 },
            transcripts: { used: 2, limit: PLAN_QUOTAS[sub.plan].transcripts, remaining: 3 },
            summaries: { used: 1, limit: PLAN_QUOTAS[sub.plan].summaries, remaining: 7 },
            askAiQuestions: { used: 25, limit: PLAN_QUOTAS[sub.plan].askAiQuestions, remaining: 0 },
            flashcardSets: { used: 1, limit: PLAN_QUOTAS[sub.plan].flashcardSets, remaining: 4 },
            quizzes: { used: 1, limit: PLAN_QUOTAS[sub.plan].quizzes, remaining: 4 }
          },
          estimatedMonthlyCostUsd: 0.14
        })
      }
    });

    // Free user blocked at quota limit on Ask AI
    const blockedAsk = await request(app)
      .post("/api/chat/ask")
      .set("Authorization", "Bearer token-a")
      .send({ videoId: "dQw4w9WgXcQ", question: "What is 2NF?" });
    expect(blockedAsk.status).toBe(429);
    expect(blockedAsk.body.error.code).toBe("QUOTA_EXCEEDED");

    // Usage summary
    const usageRes = await request(app)
      .get("/api/usage")
      .set("Authorization", "Bearer token-a");
    expect(usageRes.status).toBe(200);
    expect(usageRes.body.data.features.askAiQuestions.remaining).toBe(0);

    // Create Stripe checkout session
    const checkoutRes = await request(app)
      .post("/api/subscriptions/checkout")
      .set("Authorization", "Bearer token-a")
      .send({ provider: "stripe", interval: "monthly" });
    expect(checkoutRes.status).toBe(201);
    expect(checkoutRes.body.data.checkoutUrl).toContain("stripe/monthly");

    // Cancel Pro & check billing history
    currentPlan = "pro";
    const cancelRes = await request(app)
      .post("/api/subscriptions/cancel")
      .set("Authorization", "Bearer token-a");
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.cancelAtPeriodEnd).toBe(true);

    const historyRes = await request(app)
      .get("/api/subscriptions/billing-history")
      .set("Authorization", "Bearer token-a");
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data).toHaveLength(1);
  });
});
