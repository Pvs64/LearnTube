import type { NotesDto, SummaryDto } from "@learntube/shared";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { parseApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import type { SubscriptionDocument, UserDocument } from "../models";
import {
  runHierarchicalSummarization,
  type StudyMaterialAiProvider
} from "../services/studyMaterial.service";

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

describe("Phase 5 Summary & Notes Engine", () => {
  it("uses direct synthesis for short videos and hierarchical section->global synthesis for long videos", async () => {
    const summarizeSectionSpy = vi.fn(async ({ chunk }) => ({
      section: {
        title: chunk.topicHint ?? `Part ${chunk.chunkIndex + 1}`,
        startSeconds: chunk.startSeconds,
        endSeconds: chunk.endSeconds,
        summary: `Section summary for ${chunk.chunkIndex}`,
        bulletPoints: ["Point A"]
      },
      tokensUsed: 40
    }));

    const synthesizeSummarySpy = vi.fn(async ({ depth, sectionSummaries }) => ({
      payload: {
        overview: `Synthesized ${depth} overview`,
        keyTakeaways: ["Takeaway 1", "Takeaway 2"],
        sections: sectionSummaries ?? []
      },
      tokensUsed: 80
    }));

    const provider: StudyMaterialAiProvider = {
      modelName: "mock-gpt",
      summarizeSection: summarizeSectionSpy,
      synthesizeSummary: synthesizeSummarySpy,
      generateNotes: async () => ({
        payload: {
          definitions: [],
          importantConcepts: [],
          examples: [],
          formulas: [],
          technicalExplanations: [],
          examOrientedNotes: [],
          timestampReferences: []
        },
        tokensUsed: 50
      })
    };

    const shortResult = await runHierarchicalSummarization({
      chunks: [
        { chunkIndex: 0, startSeconds: 0, endSeconds: 60, text: "Short intro", tokenEstimate: 50 },
        { chunkIndex: 1, startSeconds: 60, endSeconds: 120, text: "Short outro", tokenEstimate: 50 }
      ],
      fallbackText: "Short intro Short outro",
      depth: "quick",
      language: "english",
      provider
    });

    expect(shortResult.hierarchicalUsed).toBe(false);
    expect(summarizeSectionSpy).not.toHaveBeenCalled();

    const longResult = await runHierarchicalSummarization({
      chunks: [
        { chunkIndex: 0, startSeconds: 0, endSeconds: 100, text: "Chunk 0", tokenEstimate: 200 },
        { chunkIndex: 1, startSeconds: 100, endSeconds: 200, text: "Chunk 1", tokenEstimate: 200 },
        { chunkIndex: 2, startSeconds: 200, endSeconds: 300, text: "Chunk 2", tokenEstimate: 200 },
        { chunkIndex: 3, startSeconds: 300, endSeconds: 400, text: "Chunk 3", tokenEstimate: 200 }
      ],
      fallbackText: "Long lecture",
      depth: "chapter_wise",
      language: "hinglish",
      provider
    });

    expect(longResult.hierarchicalUsed).toBe(true);
    expect(summarizeSectionSpy).toHaveBeenCalledTimes(4);
    expect(longResult.payload.sections).toHaveLength(4);
    expect(longResult.totalTokens).toBe(4 * 40 + 80);
  });

  it("serves /api/summaries and /api/notes endpoints with validation, save, and edit support", async () => {
    const summaries = new Map<string, SummaryDto>();
    const notesStore = new Map<string, NotesDto>();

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
      summariesRouterDeps: {
        generateSummaryHandler: async (ownerId, input) => {
          const now = new Date().toISOString();
          const dto: SummaryDto = {
            id: `sum_${input.videoId}_${input.depth}_${input.language}`,
            videoId: input.videoId,
            transcriptRef: "tr_1",
            depth: input.depth,
            language: input.language,
            overview: `Overview in ${input.language}`,
            keyTakeaways: ["Key point 1"],
            sections: [
              {
                title: "Introduction",
                startSeconds: 0,
                endSeconds: 45,
                summary: "Intro section",
                bulletPoints: ["Point 1"]
              }
            ],
            hierarchicalUsed: false,
            isSaved: false,
            modelUsed: "gpt-4o-mini",
            createdAt: now,
            updatedAt: now
          };
          summaries.set(`${ownerId}:${input.videoId}:${input.depth}:${input.language}`, dto);
          return dto;
        },
        getSummaryHandler: async (ownerId, videoId, depth, language) =>
          summaries.get(`${ownerId}:${videoId}:${depth}:${language}`) ?? null,
        toggleSaveHandler: async (_ownerId, id, isSaved) => {
          const found = Array.from(summaries.values()).find((s) => s.id === id);
          if (!found) throw AppError.notFound("Summary not found");
          found.isSaved = isSaved;
          return found;
        }
      },
      notesRouterDeps: {
        generateNotesHandler: async (ownerId, input) => {
          const now = new Date().toISOString();
          const dto: NotesDto = {
            id: `notes_${input.videoId}_${input.language}`,
            videoId: input.videoId,
            transcriptRef: "tr_1",
            language: input.language,
            selectedChunkIndices: input.selectedChunkIndices,
            definitions: [{ term: "3NF", definition: "Eliminates transitive dependency", startSeconds: 30 }],
            importantConcepts: [],
            examples: [],
            formulas: [],
            technicalExplanations: [],
            examOrientedNotes: [{ point: "Check candidate keys", highYieldReason: "Frequent MCQ topic" }],
            timestampReferences: [{ label: "3NF", startSeconds: 30 }],
            isSaved: false,
            modelUsed: "gpt-4o-mini",
            createdAt: now,
            updatedAt: now
          };
          notesStore.set(`${ownerId}:${input.videoId}:${input.language}`, dto);
          return dto;
        },
        getNotesHandler: async (ownerId, videoId, language) =>
          notesStore.get(`${ownerId}:${videoId}:${language}`) ?? null,
        updateNotesHandler: async (ownerId, videoId, language, input) => {
          const found = notesStore.get(`${ownerId}:${videoId}:${language}`);
          if (!found) throw AppError.notFound("Notes not found");
          if (input.customMarkdown !== undefined) found.customMarkdown = input.customMarkdown;
          if (input.isSaved !== undefined) found.isSaved = input.isSaved;
          return found;
        }
      }
    });

    // Validate depth enum
    const badDepthRes = await request(app)
      .post("/api/summaries/generate")
      .set("Authorization", "Bearer token-a")
      .send({ videoId: "dQw4w9WgXcQ", depth: "invalid_depth", language: "english" });
    expect(badDepthRes.status).toBe(400);

    // Generate & save summary
    const sumRes = await request(app)
      .post("/api/summaries/generate")
      .set("Authorization", "Bearer token-a")
      .send({ videoId: "dQw4w9WgXcQ", depth: "topic_wise", language: "hinglish" });
    expect(sumRes.status).toBe(200);
    expect(sumRes.body.data.depth).toBe("topic_wise");

    const saveSumRes = await request(app)
      .patch(`/api/summaries/${sumRes.body.data.id}/save`)
      .set("Authorization", "Bearer token-a")
      .send({ isSaved: true });
    expect(saveSumRes.status).toBe(200);
    expect(saveSumRes.body.data.isSaved).toBe(true);

    // Generate notes from selected chunks & edit custom Markdown
    const notesRes = await request(app)
      .post("/api/notes/generate")
      .set("Authorization", "Bearer token-a")
      .send({
        videoId: "dQw4w9WgXcQ",
        language: "english",
        selectedChunkIndices: [0, 2]
      });
    expect(notesRes.status).toBe(200);
    expect(notesRes.body.data.definitions[0].term).toBe("3NF");

    const editNotesRes = await request(app)
      .patch("/api/notes/dQw4w9WgXcQ?lang=english")
      .set("Authorization", "Bearer token-a")
      .send({ customMarkdown: "# Custom Edited Notes\n- 3NF point", isSaved: true });
    expect(editNotesRes.status).toBe(200);
    expect(editNotesRes.body.data.customMarkdown).toContain("Custom Edited Notes");
    expect(editNotesRes.body.data.isSaved).toBe(true);
  });
});
