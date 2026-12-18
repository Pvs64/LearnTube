import type {
  FolderDto,
  LibraryItemDto,
  LibraryWorkspaceDto,
  RecentVideoDto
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

describe("Phase 8 Learning Library & History routes", () => {
  it("manages folders, saved items, filtering, recent videos, and enforces ownership isolation", async () => {
    const folders = new Map<string, FolderDto & { ownerId: string }>();
    const items = new Map<string, LibraryItemDto & { ownerId: string }>();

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
      libraryRouterDeps: {
        createFolderHandler: async (ownerId, input) => {
          const now = new Date().toISOString();
          const folder: FolderDto & { ownerId: string } = {
            id: `folder_${folders.size + 1}`,
            ownerId,
            name: input.name,
            color: input.color,
            itemCount: 0,
            createdAt: now,
            updatedAt: now
          };
          folders.set(folder.id, folder);
          return folder;
        },
        updateFolderHandler: async (ownerId, folderId, input) => {
          const folder = folders.get(folderId);
          if (!folder) throw AppError.notFound("Folder not found");
          if (folder.ownerId !== ownerId) throw AppError.forbidden("Forbidden");
          if (input.name) folder.name = input.name;
          return folder;
        },
        deleteFolderHandler: async (ownerId, folderId) => {
          const folder = folders.get(folderId);
          if (!folder) throw AppError.notFound("Folder not found");
          if (folder.ownerId !== ownerId) throw AppError.forbidden("Forbidden");
          for (const item of items.values()) {
            if (item.ownerId === ownerId && item.folderId === folderId) {
              item.folderId = null;
            }
          }
          folders.delete(folderId);
          return { deleted: true, id: folderId };
        },
        saveItemHandler: async (ownerId, input) => {
          if (input.folderId) {
            const folder = folders.get(input.folderId);
            if (!folder) throw AppError.notFound("Folder not found");
            if (folder.ownerId !== ownerId) throw AppError.forbidden("Forbidden");
          }
          const now = new Date().toISOString();
          const item: LibraryItemDto & { ownerId: string } = {
            id: `item_${items.size + 1}`,
            ownerId,
            videoId: input.videoId,
            videoTitle: input.title,
            thumbnailUrl: `https://i.ytimg.com/vi/${input.videoId}/hqdefault.jpg`,
            kind: input.kind,
            title: input.title,
            resourceId: input.resourceId,
            folderId: input.folderId ?? null,
            notesSnippet: input.notesSnippet,
            lastAccessedAt: now,
            createdAt: now,
            updatedAt: now
          };
          items.set(item.id, item);
          return item;
        },
        moveItemHandler: async (ownerId, itemId, folderId) => {
          const item = items.get(itemId);
          if (!item) throw AppError.notFound("Item not found");
          if (item.ownerId !== ownerId) throw AppError.forbidden("Forbidden");
          if (folderId) {
            const folder = folders.get(folderId);
            if (!folder || folder.ownerId !== ownerId) throw AppError.forbidden("Forbidden");
          }
          item.folderId = folderId;
          return item;
        },
        deleteItemHandler: async (ownerId, itemId) => {
          const item = items.get(itemId);
          if (!item) throw AppError.notFound("Item not found");
          if (item.ownerId !== ownerId) throw AppError.forbidden("Forbidden");
          items.delete(itemId);
          return { deleted: true, id: itemId };
        },
        getWorkspaceHandler: async (ownerId, filters): Promise<LibraryWorkspaceDto> => {
          const ownedFolders = Array.from(folders.values()).filter((f) => f.ownerId === ownerId);
          const ownedItems = Array.from(items.values()).filter((item) => {
            if (item.ownerId !== ownerId) return false;
            if (filters.kind && item.kind !== filters.kind) return false;
            if (filters.folderId && item.folderId !== filters.folderId) return false;
            if (filters.q && !item.title.toLowerCase().includes(filters.q.toLowerCase())) {
              return false;
            }
            return true;
          });
          const recentVideos: RecentVideoDto[] = [];
          return { folders: ownedFolders, items: ownedItems, recentVideos };
        }
      }
    });

    // Create folder for User A
    const folderRes = await request(app)
      .post("/api/library/folders")
      .set("Authorization", "Bearer token-a")
      .send({ name: "DBMS" });
    expect(folderRes.status).toBe(201);
    const folderId = folderRes.body.data.id as string;

    // User B cannot rename or delete User A's folder
    const forbiddenRenameRes = await request(app)
      .patch(`/api/library/folders/${folderId}`)
      .set("Authorization", "Bearer token-b")
      .send({ name: "Stolen" });
    expect(forbiddenRenameRes.status).toBe(403);

    // Save item in folder
    const itemRes = await request(app)
      .post("/api/library/items")
      .set("Authorization", "Bearer token-a")
      .send({
        videoId: "dQw4w9WgXcQ",
        kind: "summary",
        title: "Normalization Summary",
        folderId
      });
    expect(itemRes.status).toBe(201);
    const itemId = itemRes.body.data.id as string;

    // Search & filter workspace
    const searchRes = await request(app)
      .get(`/api/library?q=Normalization&kind=summary&folderId=${folderId}`)
      .set("Authorization", "Bearer token-a");
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.items).toHaveLength(1);

    // User B sees empty workspace and cannot delete User A's item
    const userBWorkspace = await request(app)
      .get("/api/library")
      .set("Authorization", "Bearer token-b");
    expect(userBWorkspace.status).toBe(200);
    expect(userBWorkspace.body.data.items).toHaveLength(0);

    const forbiddenDeleteItem = await request(app)
      .delete(`/api/library/items/${itemId}`)
      .set("Authorization", "Bearer token-b");
    expect(forbiddenDeleteItem.status).toBe(403);

    // Delete folder unassigns item without deleting it
    const delFolderRes = await request(app)
      .delete(`/api/library/folders/${folderId}`)
      .set("Authorization", "Bearer token-a");
    expect(delFolderRes.status).toBe(200);

    const afterFolderDelete = await request(app)
      .get("/api/library")
      .set("Authorization", "Bearer token-a");
    expect(afterFolderDelete.body.data.items[0].folderId).toBeNull();
  });
});
