import {
  evaluateQuizAttempt,
  type FlashcardSetDto,
  type QuizAttemptDto,
  type QuizDto
} from "@learntube/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { parseApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import type { SubscriptionDocument, UserDocument } from "../models";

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
    plan: "free",
    status: "active"
  } as unknown as SubscriptionDocument;
}

describe("Phase 7 Flashcards & Quiz API routes", () => {
  it("generates flashcards, updates known/favorite status, generates quizzes, and records scored attempts", async () => {
    const sets = new Map<string, FlashcardSetDto & { ownerId: string }>();
    const quizzes = new Map<string, QuizDto & { ownerId: string }>();
    const attempts = new Map<string, QuizAttemptDto[]>();

    const app = createApp({
      env: testEnv,
      verifyBearerToken: async (token) => {
        if (token === "token-a") return { clerkId: "clerk_a" };
        if (token === "token-b") return { clerkId: "clerk_b" };
        throw AppError.unauthorized();
      },
      syncUser: async (identity) => {
        const id = identity.clerkId === "clerk_a" ? "user_a" : "user_b";
        return { user: makeFakeUser(id, identity.clerkId), subscription: makeFakeSub(id) };
      },
      flashcardsRouterDeps: {
        generateHandler: async (ownerId, input) => {
          const now = new Date().toISOString();
          const setId = `set_${ownerId}_${input.videoId}`;
          const dto: FlashcardSetDto & { ownerId: string } = {
            id: setId,
            ownerId,
            videoId: input.videoId,
            transcriptRef: "tr_1",
            language: input.language,
            topics: ["Normalization"],
            cards: [
              {
                id: "card_1",
                setId,
                index: 0,
                question: "What is 2NF?",
                answer: "Eliminates partial dependency.",
                topic: "Normalization",
                difficulty: "easy",
                status: "unseen",
                isFavorite: false,
                sourceTimestampSeconds: 30
              }
            ],
            isSaved: false,
            modelUsed: "gpt-4o-mini",
            createdAt: now,
            updatedAt: now
          };
          sets.set(`${ownerId}:${input.videoId}:${input.language}`, dto);
          return dto;
        },
        getSetHandler: async (ownerId, videoId, language) =>
          sets.get(`${ownerId}:${videoId}:${language}`) ?? null,
        updateCardHandler: async (ownerId, cardId, input) => {
          for (const setDto of sets.values()) {
            const found = setDto.cards.find((c) => c.id === cardId);
            if (found) {
              if (setDto.ownerId !== ownerId) throw AppError.forbidden("Forbidden");
              if (input.status !== undefined) found.status = input.status;
              if (input.isFavorite !== undefined) found.isFavorite = input.isFavorite;
              return found;
            }
          }
          throw AppError.notFound("Card not found");
        },
        toggleSaveSetHandler: async (ownerId, setId, isSaved) => {
          const setDto = Array.from(sets.values()).find((s) => s.id === setId);
          if (!setDto) throw AppError.notFound("Set not found");
          if (setDto.ownerId !== ownerId) throw AppError.forbidden("Forbidden");
          setDto.isSaved = isSaved;
          return setDto;
        }
      },
      quizzesRouterDeps: {
        generateHandler: async (ownerId, input) => {
          const now = new Date().toISOString();
          const quizId = `quiz_${ownerId}_${input.videoId}`;
          const dto: QuizDto & { ownerId: string } = {
            id: quizId,
            ownerId,
            videoId: input.videoId,
            transcriptRef: "tr_1",
            language: input.language,
            difficulty: input.difficulty,
            topicFilter: input.topicFilter,
            topics: ["Normalization", "Indexing"],
            questions: [
              {
                index: 0,
                question: "What does 3NF remove?",
                options: ["Partial dependency", "Transitive dependency", "Nulls", "Indexes"],
                correctOptionIndex: 1,
                explanation: "3NF eliminates transitive dependencies.",
                topic: "Normalization",
                difficulty: "medium"
              },
              {
                index: 1,
                question: "What is B+ Tree used for?",
                options: ["Hashing", "Balanced Indexing", "Sorting strings", "Caching"],
                correctOptionIndex: 1,
                explanation: "B+ Trees provide balanced range indexing.",
                topic: "Indexing",
                difficulty: "easy"
              }
            ],
            isSaved: false,
            modelUsed: "gpt-4o-mini",
            createdAt: now,
            updatedAt: now
          };
          quizzes.set(quizId, dto);
          return dto;
        },
        submitHandler: async (ownerId, quizId, input) => {
          const quiz = quizzes.get(quizId);
          if (!quiz) throw AppError.notFound("Quiz not found");
          if (quiz.ownerId !== ownerId) throw AppError.forbidden("Forbidden");

          const evalRes = evaluateQuizAttempt(quiz.questions, input.answers);
          const attempt: QuizAttemptDto = {
            id: `att_${Date.now()}`,
            quizId,
            videoId: quiz.videoId,
            score: evalRes.score,
            totalQuestions: evalRes.totalQuestions,
            accuracyPercent: evalRes.accuracyPercent,
            weakTopics: evalRes.weakTopics,
            results: evalRes.results,
            submittedAt: new Date().toISOString()
          };
          const key = `${ownerId}:${quiz.videoId}`;
          attempts.set(key, [attempt, ...(attempts.get(key) ?? [])]);
          return attempt;
        },
        listAttemptsHandler: async (ownerId, videoId) =>
          attempts.get(`${ownerId}:${videoId}`) ?? []
      }
    });

    // Generate flashcards & update card
    const fcRes = await request(app)
      .post("/api/flashcards/generate")
      .set("Authorization", "Bearer token-a")
      .send({ videoId: "dQw4w9WgXcQ", language: "hinglish", count: 5 });
    expect(fcRes.status).toBe(200);
    expect(fcRes.body.data.cards).toHaveLength(1);

    const cardUpdateRes = await request(app)
      .patch("/api/flashcards/cards/card_1")
      .set("Authorization", "Bearer token-a")
      .send({ status: "known", isFavorite: true });
    expect(cardUpdateRes.status).toBe(200);
    expect(cardUpdateRes.body.data.status).toBe("known");
    expect(cardUpdateRes.body.data.isFavorite).toBe(true);

    // User B cannot modify User A's flashcard
    const forbiddenCardRes = await request(app)
      .patch("/api/flashcards/cards/card_1")
      .set("Authorization", "Bearer token-b")
      .send({ status: "unknown" });
    expect(forbiddenCardRes.status).toBe(403);

    // Generate quiz & submit answers
    const quizRes = await request(app)
      .post("/api/quizzes/generate")
      .set("Authorization", "Bearer token-a")
      .send({ videoId: "dQw4w9WgXcQ", language: "english", questionCount: 5 });
    expect(quizRes.status).toBe(200);

    const quizId = quizRes.body.data.id as string;
    const submitRes = await request(app)
      .post(`/api/quizzes/${quizId}/submit`)
      .set("Authorization", "Bearer token-a")
      .send({
        answers: [
          { questionIndex: 0, selectedOptionIndex: 0 }, // wrong in Normalization
          { questionIndex: 1, selectedOptionIndex: 1 } // right in Indexing
        ]
      });
    expect(submitRes.status).toBe(201);
    expect(submitRes.body.data.score).toBe(1);
    expect(submitRes.body.data.weakTopics).toEqual(["Normalization"]);

    const historyRes = await request(app)
      .get("/api/quizzes/dQw4w9WgXcQ/attempts")
      .set("Authorization", "Bearer token-a");
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data).toHaveLength(1);
  });
});
