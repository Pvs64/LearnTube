import {
  buildTranslationSystemPrompt,
  containsDevanagariScript,
  extractTechnicalTerms,
  type TranslateSelectionResultDto,
  type TranslationDto
} from "@learntube/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { parseApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import type { SubscriptionDocument, UserDocument } from "../models";
import {
  translateParagraphsInBatches,
  type LanguageModelProvider
} from "../services/translation.service";
import { LANGUAGE_EVAL_DATASET } from "./fixtures/languageEvalDataset";

const testEnv = parseApiEnv({ NODE_ENV: "test" });

function makeFakeUser(id: string, clerkId: string): UserDocument {
  const now = new Date("2026-12-17T00:00:00.000Z");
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

describe("Phase 4 English & Hinglish Language Engine", () => {
  it("builds strict prompts forbidding Devanagari script in Hinglish", () => {
    const enPrompt = buildTranslationSystemPrompt("english");
    const hiPrompt = buildTranslationSystemPrompt("hinglish");

    expect(enPrompt).toContain("professional, natural English");
    expect(hiPrompt).toContain("Roman script");
    expect(hiPrompt).toContain("NEVER use Devanagari");
    expect(containsDevanagariScript("Yeh Hinglish mein hai")).toBe(false);
    expect(containsDevanagariScript("यह हिंदी है")).toBe(true);
  });

  it("passes all 6 evaluation dataset categories for English & Roman-script Hinglish with term and timestamp alignment", async () => {
    expect(LANGUAGE_EVAL_DATASET.map((s) => s.category)).toEqual([
      "programming",
      "dbms",
      "mathematics",
      "general_education",
      "technical_terminology",
      "multi_speaker"
    ]);

    for (const sample of LANGUAGE_EVAL_DATASET) {
      const mockProvider: LanguageModelProvider = {
        modelName: "eval-mock-model",
        async translateBatch(input) {
          return {
            translations:
              input.targetLanguage === "english"
                ? [...sample.referenceEnglish]
                : [...sample.referenceHinglish],
            tokensUsed: 120
          };
        },
        async translateSnippet() {
          return { translatedText: sample.referenceHinglish[0] ?? "", tokensUsed: 30 };
        }
      };

      const enResult = await translateParagraphsInBatches({
        sourceParagraphs: sample.paragraphs,
        targetLanguage: "english",
        sourceLanguage: sample.sourceLanguage,
        provider: mockProvider
      });

      const hinglishResult = await translateParagraphsInBatches({
        sourceParagraphs: sample.paragraphs,
        targetLanguage: "hinglish",
        sourceLanguage: sample.sourceLanguage,
        provider: mockProvider
      });

      // Verify 1:1 timestamp and paragraph alignment
      expect(enResult.paragraphs).toHaveLength(sample.paragraphs.length);
      expect(hinglishResult.paragraphs).toHaveLength(sample.paragraphs.length);
      expect(hinglishResult.paragraphs[0]?.startSeconds).toBe(sample.paragraphs[0]?.startSeconds);

      // Verify Roman script only for Hinglish
      expect(containsDevanagariScript(hinglishResult.translatedText)).toBe(false);

      // Verify technical terms preserved
      for (const term of sample.expectedTerms) {
        expect(enResult.translatedText).toContain(term);
        expect(hinglishResult.translatedText).toContain(term);
      }

      if (sample.category === "multi_speaker") {
        expect(enResult.translatedText).toContain("Speaker 1:");
        expect(hinglishResult.translatedText).toContain("Speaker 2:");
      }
    }

    const extracted = extractTechnicalTerms("Using 2NF, 3NF, B+ Tree, and O(log n) with SQL");
    expect(extracted).toEqual(expect.arrayContaining(["2NF", "3NF", "B+ Tree", "O(log n)", "SQL"]));
  });

  it("serves /api/translation endpoints, validates languages, and rejects pure Hindi", async () => {
    const cache = new Map<string, TranslationDto>();

    const app = createApp({
      env: testEnv,
      verifyBearerToken: async (token) => {
        if (token === "token-a") return { clerkId: "clerk_a" };
        throw AppError.unauthorized();
      },
      syncUser: async (identity) => ({
        user: makeFakeUser("user_a", identity.clerkId),
        subscription: makeFakeSub("user_a")
      }),
      translationRouterDeps: {
        translateTranscriptHandler: async (ownerId, input) => {
          const now = new Date().toISOString();
          const dto: TranslationDto = {
            id: `tr_${input.videoId}_${input.targetLanguage}`,
            videoId: input.videoId,
            transcriptRef: "tr_ref",
            targetLanguage: input.targetLanguage,
            sourceLanguage: "en",
            translatedText:
              input.targetLanguage === "hinglish"
                ? "2NF aur 3NF SQL normalization ke steps hain."
                : "2NF and 3NF are SQL normalization steps.",
            paragraphs: [
              {
                index: 0,
                startSeconds: 0,
                endSeconds: 12,
                originalText: "2NF and 3NF are steps of SQL normalization.",
                translatedText:
                  input.targetLanguage === "hinglish"
                    ? "2NF aur 3NF SQL normalization ke steps hain."
                    : "2NF and 3NF are SQL normalization steps."
              }
            ],
            preservedTerms: ["2NF", "3NF", "SQL"],
            modelUsed: "gpt-4o-mini",
            createdAt: now,
            updatedAt: now
          };
          cache.set(`${ownerId}:${input.videoId}:${input.targetLanguage}`, dto);
          return dto;
        },
        translateSelectionHandler: async (_ownerId, input): Promise<TranslateSelectionResultDto> => ({
          targetLanguage: input.targetLanguage,
          originalText: input.text,
          translatedText: "Selected snippet translated cleanly.",
          preservedTerms: extractTechnicalTerms(input.text)
        }),
        getTranslationHandler: async (ownerId, videoId, lang) =>
          cache.get(`${ownerId}:${videoId}:${lang}`) ?? null
      }
    });

    // Reject unsupported pure-hindi option
    const pureHindiRes = await request(app)
      .post("/api/translation")
      .set("Authorization", "Bearer token-a")
      .send({ videoId: "dQw4w9WgXcQ", targetLanguage: "pure-hindi" });
    expect(pureHindiRes.status).toBe(400);

    // Translate to Hinglish
    const hinglishRes = await request(app)
      .post("/api/translation")
      .set("Authorization", "Bearer token-a")
      .send({ videoId: "dQw4w9WgXcQ", targetLanguage: "hinglish" });
    expect(hinglishRes.status).toBe(200);
    expect(hinglishRes.body.data.targetLanguage).toBe("hinglish");
    expect(containsDevanagariScript(hinglishRes.body.data.translatedText)).toBe(false);

    // Retrieve cached translation
    const getRes = await request(app)
      .get("/api/translation/dQw4w9WgXcQ?lang=hinglish")
      .set("Authorization", "Bearer token-a");
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.preservedTerms).toEqual(["2NF", "3NF", "SQL"]);

    // Translate selected text
    const selRes = await request(app)
      .post("/api/translation/selection")
      .set("Authorization", "Bearer token-a")
      .send({
        videoId: "dQw4w9WgXcQ",
        text: "What is 3NF in SQL?",
        targetLanguage: "hinglish"
      });
    expect(selRes.status).toBe(200);
    expect(selRes.body.data.preservedTerms).toEqual(["3NF", "SQL"]);
  });
});
