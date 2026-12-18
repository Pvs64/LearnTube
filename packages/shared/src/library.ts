import { z } from "zod";
import type { VideoDto } from "./schemas";
import { isValidYouTubeVideoId } from "./youtube";

export const libraryItemKindSchema = z.enum([
  "video",
  "transcript",
  "summary",
  "notes",
  "flashcards",
  "quiz"
]);

export const createFolderSchema = z.object({
  name: z.string().trim().min(1, "Folder name is required").max(80),
  color: z.string().trim().max(30).optional()
});

export const updateFolderSchema = z.object({
  name: z.string().trim().min(1, "Folder name is required").max(80).optional(),
  color: z.string().trim().max(30).optional()
});

export const saveLibraryItemSchema = z.object({
  videoId: z.string().trim().refine((val) => isValidYouTubeVideoId(val), {
    message: "Must be a valid 11-character YouTube video ID"
  }),
  kind: libraryItemKindSchema,
  title: z.string().trim().min(1).max(300),
  resourceId: z.string().trim().optional(),
  folderId: z.string().trim().nullable().optional(),
  notesSnippet: z.string().trim().max(500).optional()
});

export const moveLibraryItemSchema = z.object({
  folderId: z.string().trim().nullable()
});

export type LibraryItemKind = z.infer<typeof libraryItemKindSchema>;
export type CreateFolderInput = z.infer<typeof createFolderSchema>;
export type UpdateFolderInput = z.infer<typeof updateFolderSchema>;
export type SaveLibraryItemInput = z.infer<typeof saveLibraryItemSchema>;
export type MoveLibraryItemInput = z.infer<typeof moveLibraryItemSchema>;

export interface FolderDto {
  id: string;
  name: string;
  color?: string;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface LibraryItemDto {
  id: string;
  videoId: string;
  videoTitle: string;
  thumbnailUrl: string;
  channelName?: string;
  kind: LibraryItemKind;
  title: string;
  resourceId?: string;
  folderId: string | null;
  notesSnippet?: string;
  lastAccessedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecentVideoDto extends VideoDto {
  lastViewedAt: string;
  hasTranscript: boolean;
  hasSummary: boolean;
  hasNotes: boolean;
  hasFlashcards: boolean;
  hasQuiz: boolean;
}

export interface LibraryWorkspaceDto {
  folders: FolderDto[];
  items: LibraryItemDto[];
  recentVideos: RecentVideoDto[];
}
