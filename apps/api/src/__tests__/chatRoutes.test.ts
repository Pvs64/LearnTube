import type { AskAiResponseDto, ChatMessageDto, ConversationDto } from "@learntube/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { parseApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import type { SubscriptionDocument, UserDocument } from "../models";
import { buildCitationsFromChunks } from "../services/ragChat.service";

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

describe("Phase 6 Ask AI & RAG routes", () => {
  it("builds timestamped citations from ranked chunks", () => {
    const citations = buildCitationsFromChunks(
      [
        {
          chunkIndex: 2,
          startSeconds: 125,
          endSeconds: 190,
          text: "2NF removes partial dependencies while 3NF removes transitive dependencies.",
          score: 0.92,
          semanticScore: 0.9,
          keywordScore: 1
        }
      ],
      [2]
    );

    expect(citations).toHaveLength(1);
    expect(citations[0]?.startSeconds).toBe(125);
    expect(citations[0]?.excerpt).toContain("2NF removes partial dependencies");
  });

  it("answers grounded questions with citations, flags beyond-video scope, and enforces conversation ownership", async () => {
    const conversations = new Map<string, ConversationDto & { ownerId: string }>();
    const messages = new Map<string, ChatMessageDto[]>();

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
      chatRouterDeps: {
        askHandler: async (ownerId, input): Promise<AskAiResponseDto> => {
          const convId = input.conversationId ?? "conv_a_1";
          const now = new Date().toISOString();
          const existing = conversations.get(convId);
          if (existing && existing.ownerId !== ownerId) {
            throw AppError.forbidden("Forbidden");
          }

          const conv: ConversationDto & { ownerId: string } = existing ?? {
            id: convId,
            ownerId,
            videoId: input.videoId,
            title: input.question.slice(0, 50),
            language: input.language,
            messageCount: 0,
            lastMessageAt: now,
            createdAt: now,
            updatedAt: now
          };

          const isBeyond = input.question.toLowerCase().includes("quantum");
          const userMessage: ChatMessageDto = {
            id: `msg_u_${Date.now()}`,
            conversationId: convId,
            role: "user",
            content: input.question,
            language: input.language,
            style: input.style,
            citations: [],
            groundedInVideo: true,
            createdAt: now
          };

          const assistantMessage: ChatMessageDto = {
            id: `msg_a_${Date.now()}`,
            conversationId: convId,
            role: "assistant",
            content: isBeyond
              ? "The video covers SQL normalization, not quantum computing."
              : "2NF eliminates partial dependencies and 3NF removes transitive dependencies.",
            language: input.language,
            style: input.style,
            citations: isBeyond
              ? []
              : [
                  {
                    chunkIndex: 1,
                    startSeconds: 65,
                    endSeconds: 120,
                    excerpt: "2NF eliminates partial dependency..."
                  }
                ],
            groundedInVideo: !isBeyond,
            ...(isBeyond
              ? { beyondVideoScopeNote: "Quantum computing was not covered in this video." }
              : {}),
            createdAt: now
          };

          conv.messageCount += 2;
          conversations.set(convId, conv);
          messages.set(convId, [...(messages.get(convId) ?? []), userMessage, assistantMessage]);

          return {
            conversation: conv,
            userMessage,
            assistantMessage
          };
        },
        listConversationsHandler: async (ownerId, videoId) =>
          Array.from(conversations.values()).filter(
            (c) => c.ownerId === ownerId && c.videoId === videoId
          ),
        getMessagesHandler: async (ownerId, convId) => {
          const conv = conversations.get(convId);
          if (!conv) throw AppError.notFound("Conversation not found");
          if (conv.ownerId !== ownerId) throw AppError.forbidden("Forbidden");
          return messages.get(convId) ?? [];
        }
      }
    });

    // Grounded question with timestamp citation
    const askRes = await request(app)
      .post("/api/chat/ask")
      .set("Authorization", "Bearer token-a")
      .send({
        videoId: "dQw4w9WgXcQ",
        question: "What is the difference between 2NF and 3NF?",
        language: "english",
        style: "simple"
      });
    expect(askRes.status).toBe(200);
    expect(askRes.body.data.assistantMessage.groundedInVideo).toBe(true);
    expect(askRes.body.data.assistantMessage.citations[0].startSeconds).toBe(65);

    const convId = askRes.body.data.conversation.id as string;

    // Follow-up beyond video scope
    const beyondRes = await request(app)
      .post("/api/chat/ask")
      .set("Authorization", "Bearer token-a")
      .send({
        videoId: "dQw4w9WgXcQ",
        conversationId: convId,
        question: "How does quantum computing relate to this?",
        language: "hinglish",
        style: "examples"
      });
    expect(beyondRes.status).toBe(200);
    expect(beyondRes.body.data.assistantMessage.groundedInVideo).toBe(false);
    expect(beyondRes.body.data.assistantMessage.beyondVideoScopeNote).toContain("not covered");

    // Conversation ownership check (User B cannot read User A's messages)
    const forbiddenRes = await request(app)
      .get(`/api/chat/conversations/${convId}/messages`)
      .set("Authorization", "Bearer token-b");
    expect(forbiddenRes.status).toBe(403);

    const historyRes = await request(app)
      .get(`/api/chat/conversations/${convId}/messages`)
      .set("Authorization", "Bearer token-a");
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data).toHaveLength(4);
  });
});
