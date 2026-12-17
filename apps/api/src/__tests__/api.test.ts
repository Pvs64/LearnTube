import type { VideoDto } from "@learntube/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { parseApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import type { SubscriptionDocument, UserDocument } from "../models";

const testEnv = parseApiEnv({ NODE_ENV: "test" });

function makeFakeUser(id: string, clerkId: string, email: string): UserDocument {
  const now = new Date("2026-12-17T00:00:00.000Z");
  return {
    _id: id,
    clerkId,
    email,
    fullName: "Test Learner",
    preferences: { outputLanguage: "english", theme: "dark" },
    createdAt: now,
    updatedAt: now
  } as unknown as UserDocument;
}

function makeFakeSubscription(userId: string): SubscriptionDocument {
  return {
    _id: `sub_${userId}`,
    userId,
    plan: "free",
    status: "active"
  } as unknown as SubscriptionDocument;
}

function buildTestApp() {
  const users = new Map<string, UserDocument>([
    ["clerk_user_a", makeFakeUser("user_a", "clerk_user_a", "a@learntube.dev")],
    ["clerk_user_b", makeFakeUser("user_b", "clerk_user_b", "b@learntube.dev")]
  ]);
  const videos = new Map<string, VideoDto>();

  return createApp({
    env: testEnv,
    verifyBearerToken: async (token) => {
      if (token === "valid-token-a") {
        return { clerkId: "clerk_user_a", email: "a@learntube.dev" };
      }
      if (token === "valid-token-b") {
        return { clerkId: "clerk_user_b", email: "b@learntube.dev" };
      }
      throw AppError.unauthorized("Invalid token");
    },
    syncUser: async (identity) => {
      const user = users.get(identity.clerkId);
      if (!user) {
        throw AppError.unauthorized("Unknown user");
      }
      return { user, subscription: makeFakeSubscription(String(user._id)) };
    },
    usersRouterDeps: {
      updatePreferences: async (userId, input) => {
        const user = Array.from(users.values()).find((u) => String(u._id) === userId);
        if (!user) return null;
        if (input.outputLanguage) user.preferences.outputLanguage = input.outputLanguage;
        if (input.theme) user.preferences.theme = input.theme;
        return {
          id: String(user._id),
          clerkId: user.clerkId,
          email: user.email,
          fullName: user.fullName,
          preferences: { ...user.preferences },
          subscription: { plan: "free", status: "active" },
          createdAt: user.createdAt.toISOString(),
          updatedAt: user.updatedAt.toISOString()
        };
      }
    },
    videosRouterDeps: {
      listVideos: async (ownerId) =>
        Array.from(videos.values()).filter((v) => v.ownerId === ownerId),
      upsertVideo: async (ownerId, input) => {
        const id = `vid_${ownerId}_${input.videoId}`;
        const now = new Date().toISOString();
        const dto: VideoDto = {
          id,
          ownerId,
          videoId: input.videoId,
          url: `https://www.youtube.com/watch?v=${input.videoId}`,
          title: input.title,
          channelName: input.channelName,
          thumbnailUrl: `https://i.ytimg.com/vi/${input.videoId}/hqdefault.jpg`,
          isShorts: input.isShorts ?? false,
          createdAt: now,
          updatedAt: now
        };
        videos.set(id, dto);
        return dto;
      },
      getVideoById: async (ownerId, id) => {
        const video = videos.get(id);
        if (!video) throw AppError.notFound("Video not found");
        if (video.ownerId !== ownerId) throw AppError.forbidden("Forbidden");
        return video;
      },
      deleteVideoById: async (ownerId, id) => {
        const video = videos.get(id);
        if (!video) throw AppError.notFound("Video not found");
        if (video.ownerId !== ownerId) throw AppError.forbidden("Forbidden");
        videos.delete(id);
        return { deleted: true, id };
      }
    }
  });
}

describe("LearnTube API Phase 2 routes", () => {
  it("returns 200 on GET /api/health without authentication", async () => {
    const app = buildTestApp();
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe("ok");
  });

  it("rejects unauthenticated requests on protected routes with 401", async () => {
    const app = buildTestApp();

    const meRes = await request(app).get("/api/users/me");
    expect(meRes.status).toBe(401);

    const videosRes = await request(app)
      .post("/api/videos")
      .send({ ownerId: "user_a", videoId: "dQw4w9WgXcQ", url: "https://youtube.com/watch?v=dQw4w9WgXcQ", title: "Spoofed" });
    expect(videosRes.status).toBe(401);

    const invalidTokenRes = await request(app)
      .get("/api/users/me")
      .set("Authorization", "Bearer bad-token");
    expect(invalidTokenRes.status).toBe(401);
  });

  it("returns verified user profile and updates preferences with Zod validation", async () => {
    const app = buildTestApp();

    const meRes = await request(app)
      .get("/api/users/me")
      .set("Authorization", "Bearer valid-token-a");
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.clerkId).toBe("clerk_user_a");
    expect(meRes.body.data.subscription.plan).toBe("free");

    const invalidPrefRes = await request(app)
      .patch("/api/users/me/preferences")
      .set("Authorization", "Bearer valid-token-a")
      .send({ outputLanguage: "pure-hindi" });
    expect(invalidPrefRes.status).toBe(400);

    const validPrefRes = await request(app)
      .patch("/api/users/me/preferences")
      .set("Authorization", "Bearer valid-token-a")
      .send({ outputLanguage: "hinglish" });
    expect(validPrefRes.status).toBe(200);
    expect(validPrefRes.body.data.preferences.outputLanguage).toBe("hinglish");
  });

  it("validates video payloads and enforces per-user ownership isolation", async () => {
    const app = buildTestApp();

    const invalidVideoRes = await request(app)
      .post("/api/videos")
      .set("Authorization", "Bearer valid-token-a")
      .send({
        videoId: "too-short",
        url: "https://www.youtube.com/watch?v=too-short",
        title: "Bad"
      });
    expect(invalidVideoRes.status).toBe(400);

    const createRes = await request(app)
      .post("/api/videos")
      .set("Authorization", "Bearer valid-token-a")
      .send({
        ownerId: "user_b",
        videoId: "dQw4w9WgXcQ",
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        title: "DBMS Lecture 1"
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.ownerId).toBe("user_a");

    const createdId = createRes.body.data.id as string;

    const userBReadRes = await request(app)
      .get(`/api/videos/${createdId}`)
      .set("Authorization", "Bearer valid-token-b");
    expect(userBReadRes.status).toBe(403);

    const userBDeleteRes = await request(app)
      .delete(`/api/videos/${createdId}`)
      .set("Authorization", "Bearer valid-token-b");
    expect(userBDeleteRes.status).toBe(403);

    const userADeleteRes = await request(app)
      .delete(`/api/videos/${createdId}`)
      .set("Authorization", "Bearer valid-token-a");
    expect(userADeleteRes.status).toBe(200);
    expect(userADeleteRes.body.data.deleted).toBe(true);
  });
});
