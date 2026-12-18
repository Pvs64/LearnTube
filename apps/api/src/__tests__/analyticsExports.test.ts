import type { LearningAnalyticsDto } from "@learntube/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { parseApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import type { SubscriptionDocument, UserDocument } from "../models";
import { buildSimplePdfBuffer } from "../services/export.service";

const testEnv = parseApiEnv({ NODE_ENV: "test" });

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

function makeFakeSub(userId: string): SubscriptionDocument {
  return {
    _id: `sub_${userId}`,
    userId,
    plan: "pro",
    status: "active"
  } as unknown as SubscriptionDocument;
}

describe("Phase 10 Analytics, Spaced Repetition & Export routes", () => {
  it("generates a valid multi-line PDF buffer", () => {
    const longBody = Array.from({ length: 60 }, (_, i) => `Line ${i + 1}: DBMS 3NF note.`).join("\n");
    const pdfBuffer = buildSimplePdfBuffer("DBMS Lecture Notes", longBody);
    const pdfText = pdfBuffer.toString("utf8");

    expect(pdfText.startsWith("%PDF-1.4")).toBe(true);
    expect(pdfText).toContain("DBMS Lecture Notes");
    expect(pdfText.trim().endsWith("%%EOF")).toBe(true);
  });

  it("serves /api/analytics, spaced repetition review, goals update, and downloadable /api/exports", async () => {
    const sampleAnalytics: LearningAnalyticsDto = {
      videosProcessed: 4,
      transcriptsProcessed: 3,
      summariesGenerated: 3,
      totalQuizAttempts: 2,
      averageQuizScorePercent: 80,
      totalFlashcards: 20,
      masteredFlashcards: 12,
      dueFlashcardsCount: 3,
      dueFlashcards: [],
      weakTopics: ["Indexing"],
      currentStreakDays: 3,
      longestStreakDays: 5,
      weeklyActivity: [],
      subjectProgress: [{ subject: "DBMS", itemsCount: 3, masteredCards: 10, totalCards: 15 }],
      goals: {
        dailyVideosTarget: 2,
        dailyCardsTarget: 20,
        weeklyQuizzesTarget: 5,
        remindersEnabled: true
      },
      recommendations: [
        {
          id: "rec-1",
          priority: "high",
          reason: "3 spaced-repetition flashcards are due.",
          actionLabel: "Review Due Cards"
        }
      ]
    };

    const app = createApp({
      env: testEnv,
      verifyBearerToken: async (token) => {
        if (token === "token-a") return { clerkId: "clerk_a" };
        throw AppError.unauthorized();
      },
      syncUser: async () => ({
        user: makeFakeUser("user_a", "clerk_a"),
        subscription: makeFakeSub("user_a")
      }),
      analyticsRouterDeps: {
        getAnalyticsHandler: async () => sampleAnalytics,
        reviewCardHandler: async (_ownerId, cardId, rating) => ({
          card: {
            id: cardId,
            setId: "set_1",
            index: 0,
            question: "What is 3NF?",
            answer: "Removes transitive dependency.",
            topic: "Normalization",
            difficulty: "medium",
            status: rating === "good" ? "known" : "unknown",
            isFavorite: false
          },
          nextReviewAt: "2026-12-24T00:00:00.000Z",
          intervalDays: 6
        }),
        updateGoalsHandler: async (_userId, input) => ({
          dailyVideosTarget: input.dailyVideosTarget ?? 2,
          dailyCardsTarget: input.dailyCardsTarget ?? 20,
          weeklyQuizzesTarget: input.weeklyQuizzesTarget ?? 5,
          remindersEnabled: input.remindersEnabled ?? true
        })
      },
      exportsRouterDeps: {
        exportHandler: async ({ videoId, kind, format }) => {
          if (kind === "notes" && format === "pdf") {
            return {
              fileName: `${videoId}-notes.pdf`,
              mimeType: "application/pdf",
              buffer: buildSimplePdfBuffer("Study Notes", "3NF removes transitive dependency.")
            };
          }
          return {
            fileName: `${videoId}-${kind}.${format}`,
            mimeType: "text/csv; charset=utf-8",
            buffer: Buffer.from("Question,Answer\n\"What is 3NF?\",\"Removes transitive dependency\"", "utf8")
          };
        }
      }
    });

    const analyticsRes = await request(app)
      .get("/api/analytics")
      .set("Authorization", "Bearer token-a");
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.currentStreakDays).toBe(3);

    const reviewRes = await request(app)
      .post("/api/analytics/spaced-repetition/card_1/review")
      .set("Authorization", "Bearer token-a")
      .send({ rating: "good" });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.data.intervalDays).toBe(6);

    const goalsRes = await request(app)
      .patch("/api/analytics/goals")
      .set("Authorization", "Bearer token-a")
      .send({ dailyCardsTarget: 30, remindersEnabled: false });
    expect(goalsRes.status).toBe(200);
    expect(goalsRes.body.data.dailyCardsTarget).toBe(30);

    const pdfExportRes = await request(app)
      .get("/api/exports/dQw4w9WgXcQ?kind=notes&format=pdf&lang=english")
      .set("Authorization", "Bearer token-a");
    expect(pdfExportRes.status).toBe(200);
    expect(pdfExportRes.headers["content-type"]).toContain("application/pdf");
    expect(pdfExportRes.headers["content-disposition"]).toContain("dQw4w9WgXcQ-notes.pdf");
  });
});
