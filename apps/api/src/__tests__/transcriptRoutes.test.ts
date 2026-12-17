import {
  buildTopicAwareChunks,
  parseTranscriptByFormat,
  segmentIntoParagraphs,
  type ProcessingJobDto,
  type TranscriptDto
} from "@learntube/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { parseApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import type { SubscriptionDocument, UserDocument } from "../models";
import { normalizeProviderPayload } from "../services/licensedTranscript.service";
import { transcribeAudioWithChunking } from "../services/transcription.service";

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

describe("Phase 3 transcript routes, chunked transcription, and provider normalization", () => {
  it("normalizes licensed provider payloads into canonical segments", () => {
    const normalized = normalizeProviderPayload({
      provider: "test-licensed",
      language: "en",
      segments: [
        { start: 0, duration: 4, text: "Hello world" },
        { offset: 4, duration: 5, text: "Second segment" }
      ]
    });

    expect(normalized.providerName).toBe("test-licensed");
    expect(normalized.segments).toHaveLength(2);
    expect(normalized.segments[1]?.endSeconds).toBe(9);
  });

  it("splits long audio buffers into chunks and preserves timestamps across chunks", async () => {
    const buffer = Buffer.alloc(25, 1);
    const result = await transcribeAudioWithChunking({
      buffer,
      mimeType: "audio/mpeg",
      fileName: "lecture.mp3",
      maxChunkBytes: 10,
      provider: {
        async transcribeChunk(input) {
          return {
            language: "en",
            durationSeconds: 30,
            segments: [
              {
                index: 0,
                startSeconds: 1,
                endSeconds: 10,
                text: `Transcribed ${input.fileName}`
              }
            ]
          };
        }
      }
    });

    expect(result.segments).toHaveLength(3);
    expect(result.segments[0]?.startSeconds).toBe(1);
    expect(result.segments[1]?.startSeconds).toBe(31);
    expect(result.segments[2]?.startSeconds).toBe(61);
  });

  it("validates authorization attestation, supports Route A/B, search, and job ownership", async () => {
    const transcripts = new Map<string, TranscriptDto>();
    const jobs = new Map<string, ProcessingJobDto & { ownerId: string }>([
      [
        "job_owned_by_a",
        {
          jobId: "job_owned_by_a",
          ownerId: "user_a",
          type: "audio_transcription",
          status: "failed",
          videoId: "dQw4w9WgXcQ",
          attempts: 1,
          error: "Transient timeout",
          progressPercent: 40,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }
      ]
    ]);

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
      transcriptsRouterDeps: {
        uploadTextHandler: async (ownerId, input) => {
          const segments = parseTranscriptByFormat(input.content, input.format);
          const paragraphs = segmentIntoParagraphs(segments);
          const chunks = buildTopicAwareChunks(paragraphs);
          const now = new Date().toISOString();
          const dto: TranscriptDto = {
            id: `tr_${ownerId}_${input.videoId}`,
            videoId: input.videoId,
            videoRef: `vid_${input.videoId}`,
            source: "upload_text",
            language: input.language ?? "en",
            originalText: segments.map((s) => s.text).join(" "),
            normalizedText: paragraphs.map((p) => p.text).join("\n\n"),
            segments,
            paragraphs,
            chunks: chunks.map((c, idx) => ({ ...c, id: `chunk_${idx}` })),
            rawAudioDeleted: true,
            createdAt: now,
            updatedAt: now
          };
          transcripts.set(`${ownerId}:${input.videoId}`, dto);
          return dto;
        },
        fetchLicensedHandler: async (ownerId, input) => {
          const now = new Date().toISOString();
          const dto: TranscriptDto = {
            id: `tr_lic_${ownerId}_${input.videoId}`,
            videoId: input.videoId,
            videoRef: `vid_${input.videoId}`,
            source: "licensed_provider",
            language: "en",
            originalText: "Licensed transcript text about 2NF and 3NF.",
            normalizedText: "Licensed transcript text about 2NF and 3NF.",
            segments: [
              {
                index: 0,
                startSeconds: 12,
                endSeconds: 20,
                text: "Licensed transcript text about 2NF and 3NF."
              }
            ],
            paragraphs: [
              {
                index: 0,
                startSeconds: 12,
                endSeconds: 20,
                text: "Licensed transcript text about 2NF and 3NF.",
                segmentIndices: [0]
              }
            ],
            chunks: [
              {
                id: "chunk_0",
                chunkIndex: 0,
                startSeconds: 12,
                endSeconds: 20,
                text: "Licensed transcript text about 2NF and 3NF.",
                tokenEstimate: 10
              }
            ],
            rawAudioDeleted: true,
            createdAt: now,
            updatedAt: now
          };
          transcripts.set(`${ownerId}:${input.videoId}`, dto);
          return dto;
        },
        getTranscriptHandler: async (ownerId, videoId) =>
          transcripts.get(`${ownerId}:${videoId}`) ?? null
      },
      processingRouterDeps: {
        getJob: async (userId, jobId) => {
          const job = jobs.get(jobId);
          if (!job) throw AppError.notFound("Job not found");
          if (job.ownerId !== userId) throw AppError.forbidden("Forbidden");
          return job;
        },
        retryJob: async (userId, jobId) => {
          const job = jobs.get(jobId);
          if (!job) throw AppError.notFound("Job not found");
          if (job.ownerId !== userId) throw AppError.forbidden("Forbidden");
          job.status = "queued";
          job.error = undefined;
          return job;
        }
      }
    });

    // Reject missing authorization attestation
    const unauthTextRes = await request(app)
      .post("/api/transcripts/upload-text")
      .set("Authorization", "Bearer token-a")
      .send({
        videoId: "dQw4w9WgXcQ",
        format: "plain",
        content: "Some authorized lecture transcript text.",
        authorized: false
      });
    expect(unauthTextRes.status).toBe(400);

    // Route A: Valid text upload
    const uploadRes = await request(app)
      .post("/api/transcripts/upload-text")
      .set("Authorization", "Bearer token-a")
      .send({
        videoId: "dQw4w9WgXcQ",
        format: "plain",
        content: "[00:00] Welcome to DBMS.\n[00:15] Today we discuss 2NF and 3NF.",
        authorized: true
      });
    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.data.segments).toHaveLength(2);

    // Search endpoint
    const searchRes = await request(app)
      .get("/api/transcripts/dQw4w9WgXcQ/search?q=3NF")
      .set("Authorization", "Bearer token-a");
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data).toHaveLength(1);

    // Route B: Licensed fetch
    const licensedRes = await request(app)
      .post("/api/transcripts/fetch-licensed")
      .set("Authorization", "Bearer token-b")
      .send({ videoId: "a1B2c3D4e5F" });
    expect(licensedRes.status).toBe(201);
    expect(licensedRes.body.data.source).toBe("licensed_provider");

    // Job isolation & retry
    const forbiddenJobRes = await request(app)
      .get("/api/processing/job_owned_by_a")
      .set("Authorization", "Bearer token-b");
    expect(forbiddenJobRes.status).toBe(403);

    const retryRes = await request(app)
      .post("/api/processing/retry/job_owned_by_a")
      .set("Authorization", "Bearer token-a");
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data.status).toBe("queued");
  });
});
