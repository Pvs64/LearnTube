import {
  buildTopicAwareChunks,
  evaluateQuizAttempt,
  parseTranscriptByFormat,
  segmentIntoParagraphs,
  type AskAiResponseDto,
  type FlashcardSetDto,
  type LearningAnalyticsDto,
  type LibraryItemDto,
  type NotesDto,
  type QuizAttemptDto,
  type QuizDto,
  type SummaryDto,
  type TranscriptDto,
  type TranslationDto,
  type VideoDto
} from "@learntube/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { parseApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import { redactSensitiveData } from "../lib/logger";
import type { SubscriptionDocument, UserDocument } from "../models";
import { selectCostEffectiveModel } from "../services/costControl.service";
import { buildSimplePdfBuffer } from "../services/export.service";
import { validateAudioMagicBytes } from "../services/transcription.service";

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

describe("Phase 11 Security, Cost Control & End-to-End Journey", () => {
  it("redacts sensitive secrets and bearer tokens from structured logs", () => {
    const sanitized = redactSensitiveData({
      authorization: "Bearer eyJhbGciOiJIUzI1NiJ9.secret.sig",
      nested: {
        apiKey: "sk-live-12345",
        CLERK_SECRET_KEY: "sk_live_abc",
        message: "Failed with header Bearer super_secret_token"
      },
      safeField: "ok"
    }) as Record<string, unknown>;

    expect(sanitized.authorization).toBe("[REDACTED]");
    const nested = sanitized.nested as Record<string, unknown>;
    expect(nested.apiKey).toBe("[REDACTED]");
    expect(nested.CLERK_SECRET_KEY).toBe("[REDACTED]");
    expect(nested.message).toBe("Failed with header Bearer [REDACTED]");
    expect(sanitized.safeField).toBe("ok");
  });

  it("validates audio magic bytes to reject disguised non-audio payloads", () => {
    expect(validateAudioMagicBytes(Buffer.from([0x49, 0x44, 0x33, 0x04, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(true); // MP3 ID3
    expect(validateAudioMagicBytes(Buffer.from("RIFF1234WAVEfmt ", "ascii"))).toBe(true); // WAV
    expect(validateAudioMagicBytes(Buffer.from("OggS\x00\x02\x00\x00\x00\x00\x00\x00", "ascii"))).toBe(true); // OGG
    expect(validateAudioMagicBytes(Buffer.from("\x00\x00\x00\x18ftypM4A ", "ascii"))).toBe(true); // M4A
    expect(validateAudioMagicBytes(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0, 0, 0, 0]))).toBe(true); // WebM

    expect(validateAudioMagicBytes(Buffer.from("<html><script>alert(1)</script></html>", "utf8"))).toBe(false);
    expect(validateAudioMagicBytes(Buffer.from("MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00", "ascii"))).toBe(false);
    expect(validateAudioMagicBytes(Buffer.from("tiny"))).toBe(false);
  });

  it("enforces per-user rate limiting with X-RateLimit and Retry-After headers", async () => {
    const app = createApp({
      env: testEnv,
      rateLimitMax: 2,
      verifyBearerToken: async () => ({ clerkId: "clerk_a" }),
      syncUser: async () => ({
        user: makeFakeUser("user_a", "clerk_a"),
        subscription: makeFakeSub("user_a")
      })
    });

    const r1 = await request(app).get("/api/users/me").set("Authorization", "Bearer tok");
    expect(r1.status).toBe(200);
    expect(r1.headers["x-ratelimit-remaining"]).toBe("1");

    const r2 = await request(app).get("/api/users/me").set("Authorization", "Bearer tok");
    expect(r2.status).toBe(200);
    expect(r2.headers["x-ratelimit-remaining"]).toBe("0");

    const r3 = await request(app).get("/api/users/me").set("Authorization", "Bearer tok");
    expect(r3.status).toBe(429);
    expect(r3.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(r3.headers["retry-after"]).toBeDefined();
  });

  it("exposes unit-cost metrics via /api/usage/costs and economical model routing", async () => {
    expect(
      selectCostEffectiveModel({
        task: "summary",
        estimatedInputTokens: 3000,
        plan: "free",
        language: "hinglish"
      })
    ).toBe("gpt-4o-mini");

    const app = createApp({
      env: testEnv,
      verifyBearerToken: async () => ({ clerkId: "clerk_a" }),
      syncUser: async () => ({
        user: makeFakeUser("user_a", "clerk_a"),
        subscription: makeFakeSub("user_a")
      }),
      usageRouterDeps: {
        getCostsHandler: async () => ({
          periodStart: "2026-12-01T00:00:00.000Z",
          periodEnd: "2027-01-01T00:00:00.000Z",
          totalEstimatedCostUsd: 0.042,
          costPerSummaryUsd: 0.004,
          costPerAskAiQuestionUsd: 0.0015,
          costPerQuizGenerationUsd: 0.003,
          costPerFlashcardSetUsd: 0.0025,
          costPerTranslationUsd: 0.002,
          totalOperations: 14,
          breakdownByFeature: {
            summary: { operations: 3, units: 20000, costUsd: 0.012 }
          }
        })
      }
    });

    const costRes = await request(app)
      .get("/api/usage/costs")
      .set("Authorization", "Bearer tok");
    expect(costRes.status).toBe(200);
    expect(costRes.body.data.totalEstimatedCostUsd).toBe(0.042);
    expect(costRes.body.data.costPerSummaryUsd).toBe(0.004);
  });

  it("completes a full end-to-end learning journey across all modules", async () => {
    const now = new Date().toISOString();
    let storedVideo: VideoDto | null = null;
    let storedTranscript: TranscriptDto | null = null;
    let storedQuiz: QuizDto | null = null;

    const app = createApp({
      env: testEnv,
      verifyBearerToken: async () => ({ clerkId: "clerk_e2e" }),
      syncUser: async () => ({
        user: makeFakeUser("user_e2e", "clerk_e2e"),
        subscription: makeFakeSub("user_e2e")
      }),
      videosRouterDeps: {
        upsertVideo: async (ownerId, input) => {
          storedVideo = {
            id: "vid_doc_1",
            ownerId,
            videoId: input.videoId,
            url: input.url,
            title: input.title,
            thumbnailUrl: `https://i.ytimg.com/vi/${input.videoId}/hqdefault.jpg`,
            isShorts: false,
            createdAt: now,
            updatedAt: now
          };
          return storedVideo;
        }
      },
      transcriptsRouterDeps: {
        uploadTextHandler: async (_ownerId, input) => {
          const segments = parseTranscriptByFormat(input.content, input.format);
          const paragraphs = segmentIntoParagraphs(segments);
          const chunks = buildTopicAwareChunks(paragraphs);
          storedTranscript = {
            id: "tr_1",
            videoId: input.videoId,
            videoRef: "vid_doc_1",
            source: "upload_text",
            language: "en",
            originalText: segments.map((s) => s.text).join(" "),
            normalizedText: paragraphs.map((p) => p.text).join("\n\n"),
            segments,
            paragraphs,
            chunks: chunks.map((c, idx) => ({ ...c, id: `chunk_${idx}` })),
            rawAudioDeleted: true,
            createdAt: now,
            updatedAt: now
          };
          return storedTranscript;
        }
      },
      translationRouterDeps: {
        translateTranscriptHandler: async (_ownerId, input): Promise<TranslationDto> => ({
          id: "trans_1",
          videoId: input.videoId,
          transcriptRef: "tr_1",
          targetLanguage: input.targetLanguage,
          sourceLanguage: "en",
          translatedText: "2NF partial dependency ko remove karta hai aur 3NF transitive dependency.",
          paragraphs: [],
          preservedTerms: ["2NF", "3NF"],
          modelUsed: "gpt-4o-mini",
          createdAt: now,
          updatedAt: now
        })
      },
      summariesRouterDeps: {
        generateSummaryHandler: async (_ownerId, input): Promise<SummaryDto> => ({
          id: "sum_1",
          videoId: input.videoId,
          transcriptRef: "tr_1",
          depth: input.depth,
          language: input.language,
          overview: "Explains 2NF and 3NF.",
          keyTakeaways: ["2NF removes partial dependency"],
          sections: [],
          hierarchicalUsed: false,
          isSaved: true,
          modelUsed: "gpt-4o-mini",
          createdAt: now,
          updatedAt: now
        })
      },
      notesRouterDeps: {
        generateNotesHandler: async (_ownerId, input): Promise<NotesDto> => ({
          id: "notes_1",
          videoId: input.videoId,
          transcriptRef: "tr_1",
          language: input.language,
          definitions: [{ term: "2NF", definition: "No partial dependency", startSeconds: 0 }],
          importantConcepts: [],
          examples: [],
          formulas: [],
          technicalExplanations: [],
          examOrientedNotes: [],
          timestampReferences: [],
          isSaved: true,
          modelUsed: "gpt-4o-mini",
          createdAt: now,
          updatedAt: now
        })
      },
      chatRouterDeps: {
        askHandler: async (_ownerId, input): Promise<AskAiResponseDto> => ({
          conversation: {
            id: "conv_1",
            videoId: input.videoId,
            title: input.question,
            language: input.language,
            messageCount: 2,
            lastMessageAt: now,
            createdAt: now,
            updatedAt: now
          },
          userMessage: {
            id: "m1",
            conversationId: "conv_1",
            role: "user",
            content: input.question,
            language: input.language,
            citations: [],
            groundedInVideo: true,
            createdAt: now
          },
          assistantMessage: {
            id: "m2",
            conversationId: "conv_1",
            role: "assistant",
            content: "2NF eliminates partial dependencies.",
            language: input.language,
            citations: [{ chunkIndex: 0, startSeconds: 0, endSeconds: 15, excerpt: "2NF..." }],
            groundedInVideo: true,
            createdAt: now
          }
        })
      },
      flashcardsRouterDeps: {
        generateHandler: async (_ownerId, input): Promise<FlashcardSetDto> => ({
          id: "fc_set_1",
          videoId: input.videoId,
          transcriptRef: "tr_1",
          language: input.language,
          topics: ["Normalization"],
          cards: [
            {
              id: "fc_1",
              setId: "fc_set_1",
              index: 0,
              question: "What does 2NF remove?",
              answer: "Partial dependency",
              topic: "Normalization",
              difficulty: "easy",
              status: "unseen",
              isFavorite: false
            }
          ],
          isSaved: false,
          modelUsed: "gpt-4o-mini",
          createdAt: now,
          updatedAt: now
        })
      },
      quizzesRouterDeps: {
        generateHandler: async (_ownerId, input): Promise<QuizDto> => {
          storedQuiz = {
            id: "quiz_1",
            videoId: input.videoId,
            transcriptRef: "tr_1",
            language: input.language,
            difficulty: input.difficulty,
            topics: ["Normalization"],
            questions: [
              {
                index: 0,
                question: "What does 3NF remove?",
                options: ["Partial", "Transitive", "Atomic", "None"],
                correctOptionIndex: 1,
                explanation: "3NF removes transitive dependency.",
                topic: "Normalization",
                difficulty: "medium"
              }
            ],
            isSaved: false,
            modelUsed: "gpt-4o-mini",
            createdAt: now,
            updatedAt: now
          };
          return storedQuiz;
        },
        submitHandler: async (_ownerId, quizId, input): Promise<QuizAttemptDto> => {
          if (!storedQuiz || storedQuiz.id !== quizId) throw AppError.notFound();
          const evalRes = evaluateQuizAttempt(storedQuiz.questions, input.answers);
          return {
            id: "att_1",
            quizId,
            videoId: storedQuiz.videoId,
            ...evalRes,
            submittedAt: now
          };
        }
      },
      libraryRouterDeps: {
        saveItemHandler: async (_ownerId, input): Promise<LibraryItemDto> => ({
          id: "lib_1",
          videoId: input.videoId,
          videoTitle: input.title,
          thumbnailUrl: `https://i.ytimg.com/vi/${input.videoId}/hqdefault.jpg`,
          kind: input.kind,
          title: input.title,
          folderId: input.folderId ?? null,
          lastAccessedAt: now,
          createdAt: now,
          updatedAt: now
        })
      },
      analyticsRouterDeps: {
        getAnalyticsHandler: async (): Promise<LearningAnalyticsDto> => ({
          videosProcessed: 1,
          transcriptsProcessed: 1,
          summariesGenerated: 1,
          totalQuizAttempts: 1,
          averageQuizScorePercent: 100,
          totalFlashcards: 1,
          masteredFlashcards: 1,
          dueFlashcardsCount: 0,
          dueFlashcards: [],
          weakTopics: [],
          currentStreakDays: 1,
          longestStreakDays: 1,
          weeklyActivity: [],
          subjectProgress: [],
          goals: {
            dailyVideosTarget: 2,
            dailyCardsTarget: 20,
            weeklyQuizzesTarget: 5,
            remindersEnabled: true
          },
          recommendations: []
        })
      },
      exportsRouterDeps: {
        exportHandler: async ({ videoId }) => ({
          fileName: `${videoId}-notes.pdf`,
          mimeType: "application/pdf",
          buffer: buildSimplePdfBuffer("DBMS Notes", "2NF removes partial dependency.")
        })
      }
    });

    const authHeader = "Bearer e2e-token";
    const videoId = "dQw4w9WgXcQ";

    expect((await request(app).get("/api/health")).status).toBe(200);
    expect((await request(app).get("/api/users/me").set("Authorization", authHeader)).status).toBe(200);

    const vRes = await request(app)
      .post("/api/videos")
      .set("Authorization", authHeader)
      .send({ videoId, url: `https://www.youtube.com/watch?v=${videoId}`, title: "DBMS Lecture" });
    expect(vRes.status).toBe(201);

    const tRes = await request(app)
      .post("/api/transcripts/upload-text")
      .set("Authorization", authHeader)
      .send({
        videoId,
        format: "plain",
        content: "[00:00] 2NF removes partial dependency.\n[00:15] 3NF removes transitive dependency.",
        authorized: true
      });
    expect(tRes.status).toBe(201);

    const trRes = await request(app)
      .post("/api/translation")
      .set("Authorization", authHeader)
      .send({ videoId, targetLanguage: "hinglish" });
    expect(trRes.status).toBe(200);

    const sRes = await request(app)
      .post("/api/summaries/generate")
      .set("Authorization", authHeader)
      .send({ videoId, depth: "standard", language: "english" });
    expect(sRes.status).toBe(200);

    const nRes = await request(app)
      .post("/api/notes/generate")
      .set("Authorization", authHeader)
      .send({ videoId, language: "english" });
    expect(nRes.status).toBe(200);

    const cRes = await request(app)
      .post("/api/chat/ask")
      .set("Authorization", authHeader)
      .send({ videoId, question: "Explain 2NF", language: "english", style: "simple" });
    expect(cRes.status).toBe(200);
    expect(cRes.body.data.assistantMessage.groundedInVideo).toBe(true);

    const fcRes = await request(app)
      .post("/api/flashcards/generate")
      .set("Authorization", authHeader)
      .send({ videoId, language: "english", count: 5 });
    expect(fcRes.status).toBe(200);

    const qRes = await request(app)
      .post("/api/quizzes/generate")
      .set("Authorization", authHeader)
      .send({ videoId, language: "english", questionCount: 5 });
    expect(qRes.status).toBe(200);

    const subRes = await request(app)
      .post("/api/quizzes/quiz_1/submit")
      .set("Authorization", authHeader)
      .send({ answers: [{ questionIndex: 0, selectedOptionIndex: 1 }] });
    expect(subRes.status).toBe(201);
    expect(subRes.body.data.accuracyPercent).toBe(100);

    const libRes = await request(app)
      .post("/api/library/items")
      .set("Authorization", authHeader)
      .send({ videoId, kind: "notes", title: "DBMS Notes" });
    expect(libRes.status).toBe(201);

    const anRes = await request(app)
      .get("/api/analytics")
      .set("Authorization", authHeader);
    expect(anRes.status).toBe(200);
    expect(anRes.body.data.averageQuizScorePercent).toBe(100);

    const expRes = await request(app)
      .get(`/api/exports/${videoId}?kind=notes&format=pdf&lang=english`)
      .set("Authorization", authHeader);
    expect(expRes.status).toBe(200);
    expect(expRes.headers["content-type"]).toContain("application/pdf");
  });
});
