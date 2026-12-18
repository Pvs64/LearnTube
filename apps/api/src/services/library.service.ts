import {
  buildYouTubeThumbnailUrl,
  buildYouTubeWatchUrl,
  type CreateFolderInput,
  type FolderDto,
  type LibraryItemDto,
  type LibraryItemKind,
  type LibraryWorkspaceDto,
  type RecentVideoDto,
  type SaveLibraryItemInput,
  type UpdateFolderInput
} from "@learntube/shared";
import { isValidObjectId } from "mongoose";
import { AppError } from "../lib/errors";
import {
  ConversationModel,
  FlashcardModel,
  FlashcardSetModel,
  FolderModel,
  LibraryItemModel,
  MessageModel,
  NotesModel,
  QuizAttemptModel,
  QuizModel,
  SummaryModel,
  TranscriptChunkModel,
  TranscriptModel,
  TranscriptSourceModel,
  TranslationModel,
  VideoModel,
  type FolderDocument,
  type LibraryItemDocument
} from "../models";

export function mapFolderToDto(folder: FolderDocument, itemCount = 0): FolderDto {
  return {
    id: String(folder._id),
    name: folder.name,
    color: folder.color,
    itemCount,
    createdAt: folder.createdAt.toISOString(),
    updatedAt: folder.updatedAt.toISOString()
  };
}

export function mapLibraryItemToDto(item: LibraryItemDocument): LibraryItemDto {
  return {
    id: String(item._id),
    videoId: item.videoId,
    videoTitle: item.videoTitle,
    thumbnailUrl: item.thumbnailUrl,
    channelName: item.channelName,
    kind: item.kind,
    title: item.title,
    resourceId: item.resourceId,
    folderId: item.folderRef ? String(item.folderRef) : null,
    notesSnippet: item.notesSnippet,
    lastAccessedAt: item.lastAccessedAt.toISOString(),
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString()
  };
}

export async function listOwnedFolders(ownerId: string): Promise<FolderDto[]> {
  const [folders, items] = await Promise.all([
    FolderModel.find({ ownerId }).sort({ name: 1 }),
    LibraryItemModel.find({ ownerId, folderRef: { $ne: null } }).select("folderRef")
  ]);

  const counts = new Map<string, number>();
  for (const item of items) {
    if (item.folderRef) {
      const fid = String(item.folderRef);
      counts.set(fid, (counts.get(fid) ?? 0) + 1);
    }
  }

  return folders.map((f) => mapFolderToDto(f, counts.get(String(f._id)) ?? 0));
}

export async function createOwnedFolder(
  ownerId: string,
  input: CreateFolderInput
): Promise<FolderDto> {
  const existing = await FolderModel.findOne({ ownerId, name: input.name });
  if (existing) {
    throw AppError.badRequest(`Folder "${input.name}" already exists`);
  }

  const folder = await FolderModel.create({
    ownerId,
    name: input.name,
    color: input.color
  });
  return mapFolderToDto(folder, 0);
}

export async function updateOwnedFolder(
  ownerId: string,
  folderId: string,
  input: UpdateFolderInput
): Promise<FolderDto> {
  if (!isValidObjectId(folderId)) {
    throw AppError.badRequest("Invalid folder ID");
  }
  const folder = await FolderModel.findById(folderId);
  if (!folder) {
    throw AppError.notFound("Folder not found");
  }
  if (String(folder.ownerId) !== ownerId) {
    throw AppError.forbidden("You do not have access to this folder");
  }

  if (input.name !== undefined) folder.name = input.name;
  if (input.color !== undefined) folder.color = input.color;
  await folder.save();

  const itemCount = await LibraryItemModel.countDocuments({ ownerId, folderRef: folder._id });
  return mapFolderToDto(folder, itemCount);
}

export async function deleteOwnedFolder(
  ownerId: string,
  folderId: string
): Promise<{ deleted: true; id: string }> {
  if (!isValidObjectId(folderId)) {
    throw AppError.badRequest("Invalid folder ID");
  }
  const folder = await FolderModel.findById(folderId);
  if (!folder) {
    throw AppError.notFound("Folder not found");
  }
  if (String(folder.ownerId) !== ownerId) {
    throw AppError.forbidden("You do not have permission to delete this folder");
  }

  await LibraryItemModel.updateMany(
    { ownerId, folderRef: folder._id },
    { $set: { folderRef: null } }
  );
  await folder.deleteOne();
  return { deleted: true, id: folderId };
}

export async function saveOwnedLibraryItem(
  ownerId: string,
  input: SaveLibraryItemInput
): Promise<LibraryItemDto> {
  if (input.folderId) {
    if (!isValidObjectId(input.folderId)) {
      throw AppError.badRequest("Invalid folder ID");
    }
    const folder = await FolderModel.findById(input.folderId);
    if (!folder) {
      throw AppError.notFound("Target folder not found");
    }
    if (String(folder.ownerId) !== ownerId) {
      throw AppError.forbidden("You do not have access to the target folder");
    }
  }

  let video = await VideoModel.findOne({ ownerId, videoId: input.videoId });
  if (!video) {
    video = await VideoModel.create({
      ownerId,
      videoId: input.videoId,
      url: buildYouTubeWatchUrl(input.videoId),
      title: input.title,
      thumbnailUrl: buildYouTubeThumbnailUrl(input.videoId),
      isShorts: false,
      lastViewedAt: new Date()
    });
  }

  const item = await LibraryItemModel.findOneAndUpdate(
    {
      ownerId,
      videoId: input.videoId,
      kind: input.kind,
      ...(input.resourceId ? { resourceId: input.resourceId } : {})
    },
    {
      $set: {
        videoRef: video._id,
        videoTitle: video.title,
        thumbnailUrl: video.thumbnailUrl,
        channelName: video.channelName,
        title: input.title,
        resourceId: input.resourceId,
        folderRef: input.folderId ?? null,
        notesSnippet: input.notesSnippet,
        lastAccessedAt: new Date()
      },
      $setOnInsert: {
        ownerId,
        videoId: input.videoId,
        kind: input.kind
      }
    },
    { upsert: true, new: true }
  );

  return mapLibraryItemToDto(item);
}

export async function listOwnedLibraryItems(
  ownerId: string,
  filters: { q?: string; folderId?: string; kind?: LibraryItemKind } = {}
): Promise<LibraryItemDto[]> {
  const query: Record<string, unknown> = { ownerId };

  if (filters.kind) {
    query.kind = filters.kind;
  }
  if (filters.folderId === "unfiled") {
    query.folderRef = null;
  } else if (filters.folderId) {
    if (!isValidObjectId(filters.folderId)) {
      throw AppError.badRequest("Invalid folder filter ID");
    }
    query.folderRef = filters.folderId;
  }

  if (filters.q?.trim()) {
    const escaped = filters.q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    query.$or = [{ title: regex }, { videoTitle: regex }, { channelName: regex }];
  }

  const items = await LibraryItemModel.find(query).sort({ lastAccessedAt: -1 }).limit(100);
  return items.map(mapLibraryItemToDto);
}

export async function moveOwnedLibraryItem(
  ownerId: string,
  itemId: string,
  folderId: string | null
): Promise<LibraryItemDto> {
  if (!isValidObjectId(itemId)) {
    throw AppError.badRequest("Invalid library item ID");
  }
  const item = await LibraryItemModel.findById(itemId);
  if (!item) {
    throw AppError.notFound("Library item not found");
  }
  if (String(item.ownerId) !== ownerId) {
    throw AppError.forbidden("You do not have access to this library item");
  }

  if (folderId !== null) {
    if (!isValidObjectId(folderId)) {
      throw AppError.badRequest("Invalid target folder ID");
    }
    const folder = await FolderModel.findById(folderId);
    if (!folder) {
      throw AppError.notFound("Target folder not found");
    }
    if (String(folder.ownerId) !== ownerId) {
      throw AppError.forbidden("You do not have access to the target folder");
    }
  }

  item.set("folderRef", folderId);
  await item.save();
  return mapLibraryItemToDto(item);
}

export async function deleteOwnedLibraryItem(
  ownerId: string,
  itemId: string
): Promise<{ deleted: true; id: string }> {
  if (!isValidObjectId(itemId)) {
    throw AppError.badRequest("Invalid library item ID");
  }
  const item = await LibraryItemModel.findById(itemId);
  if (!item) {
    throw AppError.notFound("Library item not found");
  }
  if (String(item.ownerId) !== ownerId) {
    throw AppError.forbidden("You do not have permission to delete this item");
  }

  await item.deleteOne();
  return { deleted: true, id: itemId };
}

export async function listRecentVideosWithStatus(
  ownerId: string,
  limit = 15
): Promise<RecentVideoDto[]> {
  const videos = await VideoModel.find({ ownerId }).sort({ lastViewedAt: -1 }).limit(limit);
  if (videos.length === 0) return [];

  const videoIds = videos.map((v) => v.videoId);
  const [transcripts, summaries, notes, flashcardSets, quizzes] = await Promise.all([
    TranscriptModel.find({ ownerId, videoId: { $in: videoIds } }).select("videoId"),
    SummaryModel.find({ ownerId, videoId: { $in: videoIds } }).select("videoId"),
    NotesModel.find({ ownerId, videoId: { $in: videoIds } }).select("videoId"),
    FlashcardSetModel.find({ ownerId, videoId: { $in: videoIds } }).select("videoId"),
    QuizModel.find({ ownerId, videoId: { $in: videoIds } }).select("videoId")
  ]);

  const transcriptSet = new Set(transcripts.map((t) => t.videoId));
  const summarySet = new Set(summaries.map((s) => s.videoId));
  const notesSet = new Set(notes.map((n) => n.videoId));
  const flashcardSet = new Set(flashcardSets.map((f) => f.videoId));
  const quizSet = new Set(quizzes.map((q) => q.videoId));

  return videos.map((v) => ({
    id: String(v._id),
    ownerId: String(v.ownerId),
    videoId: v.videoId,
    url: v.url,
    title: v.title,
    channelName: v.channelName,
    thumbnailUrl: v.thumbnailUrl,
    isShorts: v.isShorts,
    createdAt: v.createdAt.toISOString(),
    updatedAt: v.updatedAt.toISOString(),
    lastViewedAt: (v.lastViewedAt ?? v.updatedAt).toISOString(),
    hasTranscript: transcriptSet.has(v.videoId),
    hasSummary: summarySet.has(v.videoId),
    hasNotes: notesSet.has(v.videoId),
    hasFlashcards: flashcardSet.has(v.videoId),
    hasQuiz: quizSet.has(v.videoId)
  }));
}

export async function getLibraryWorkspace(
  ownerId: string,
  filters: { q?: string; folderId?: string; kind?: LibraryItemKind } = {}
): Promise<LibraryWorkspaceDto> {
  const [folders, items, recentVideos] = await Promise.all([
    listOwnedFolders(ownerId),
    listOwnedLibraryItems(ownerId, filters),
    listRecentVideosWithStatus(ownerId, 15)
  ]);

  return { folders, items, recentVideos };
}

/**
 * Deletes a video and cascades deletion across all owned learning materials
 * so no orphaned records remain.
 */
export async function cascadeDeleteOwnedVideoData(
  ownerId: string,
  videoId: string,
  videoRef: string
): Promise<void> {
  await Promise.all([
    TranscriptModel.deleteMany({ ownerId, videoId }),
    TranscriptChunkModel.deleteMany({ ownerId, videoId }),
    TranscriptSourceModel.deleteMany({ ownerId, videoRef }),
    TranslationModel.deleteMany({ ownerId, videoId }),
    SummaryModel.deleteMany({ ownerId, videoId }),
    NotesModel.deleteMany({ ownerId, videoId }),
    ConversationModel.deleteMany({ ownerId, videoId }),
    MessageModel.deleteMany({ ownerId, videoId }),
    FlashcardSetModel.deleteMany({ ownerId, videoId }),
    FlashcardModel.deleteMany({ ownerId, videoId }),
    QuizModel.deleteMany({ ownerId, videoId }),
    QuizAttemptModel.deleteMany({ ownerId, videoId }),
    LibraryItemModel.deleteMany({ ownerId, videoId })
  ]);
}
