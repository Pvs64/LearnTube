import {
  createFolderSchema,
  libraryItemKindSchema,
  moveLibraryItemSchema,
  saveLibraryItemSchema,
  updateFolderSchema,
  type ApiSuccessResponse,
  type CreateFolderInput,
  type FolderDto,
  type LibraryItemDto,
  type LibraryItemKind,
  type LibraryWorkspaceDto,
  type MoveLibraryItemInput,
  type RecentVideoDto,
  type SaveLibraryItemInput,
  type UpdateFolderInput
} from "@learntube/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { AppError } from "../lib/errors";
import { validateBody } from "../middleware/validate";
import {
  createOwnedFolder,
  deleteOwnedFolder,
  deleteOwnedLibraryItem,
  getLibraryWorkspace,
  listRecentVideosWithStatus,
  moveOwnedLibraryItem,
  saveOwnedLibraryItem,
  updateOwnedFolder
} from "../services/library.service";

export interface LibraryRouterDeps {
  getWorkspaceHandler?: (
    ownerId: string,
    filters: { q?: string; folderId?: string; kind?: LibraryItemKind }
  ) => Promise<LibraryWorkspaceDto>;
  listRecentHandler?: (ownerId: string) => Promise<RecentVideoDto[]>;
  createFolderHandler?: (ownerId: string, input: CreateFolderInput) => Promise<FolderDto>;
  updateFolderHandler?: (
    ownerId: string,
    folderId: string,
    input: UpdateFolderInput
  ) => Promise<FolderDto>;
  deleteFolderHandler?: (
    ownerId: string,
    folderId: string
  ) => Promise<{ deleted: true; id: string }>;
  saveItemHandler?: (ownerId: string, input: SaveLibraryItemInput) => Promise<LibraryItemDto>;
  moveItemHandler?: (
    ownerId: string,
    itemId: string,
    folderId: string | null
  ) => Promise<LibraryItemDto>;
  deleteItemHandler?: (
    ownerId: string,
    itemId: string
  ) => Promise<{ deleted: true; id: string }>;
}

function readParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function createLibraryRouter(deps: LibraryRouterDeps = {}): Router {
  const router = Router();

  const handleGetWorkspace = deps.getWorkspaceHandler ?? getLibraryWorkspace;
  const handleListRecent = deps.listRecentHandler ?? ((ownerId: string) => listRecentVideosWithStatus(ownerId));
  const handleCreateFolder = deps.createFolderHandler ?? createOwnedFolder;
  const handleUpdateFolder = deps.updateFolderHandler ?? updateOwnedFolder;
  const handleDeleteFolder = deps.deleteFolderHandler ?? deleteOwnedFolder;
  const handleSaveItem = deps.saveItemHandler ?? saveOwnedLibraryItem;
  const handleMoveItem = deps.moveItemHandler ?? moveOwnedLibraryItem;
  const handleDeleteItem = deps.deleteItemHandler ?? deleteOwnedLibraryItem;

  router.get(
    "/",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<LibraryWorkspaceDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const q = typeof req.query.q === "string" ? req.query.q : undefined;
        const folderId = typeof req.query.folderId === "string" ? req.query.folderId : undefined;
        let kind: LibraryItemKind | undefined;
        if (typeof req.query.kind === "string" && req.query.kind.length > 0) {
          const parsed = libraryItemKindSchema.safeParse(req.query.kind);
          if (!parsed.success) {
            throw AppError.badRequest("Invalid library item kind filter");
          }
          kind = parsed.data;
        }

        const workspace = await handleGetWorkspace(req.auth.userId, { q, folderId, kind });
        res.json({ success: true, data: workspace });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/recent",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<RecentVideoDto[]>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const videos = await handleListRecent(req.auth.userId);
        res.json({ success: true, data: videos });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/folders",
    validateBody(createFolderSchema),
    async (req: Request, res: Response<ApiSuccessResponse<FolderDto>>, next: NextFunction) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const folder = await handleCreateFolder(
          req.auth.userId,
          req.body as CreateFolderInput
        );
        res.status(201).json({ success: true, data: folder });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/folders/:folderId",
    validateBody(updateFolderSchema),
    async (req: Request, res: Response<ApiSuccessResponse<FolderDto>>, next: NextFunction) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const folderId = readParam(req.params.folderId);
        if (!folderId) throw AppError.badRequest("Folder ID is required");
        const folder = await handleUpdateFolder(
          req.auth.userId,
          folderId,
          req.body as UpdateFolderInput
        );
        res.json({ success: true, data: folder });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    "/folders/:folderId",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<{ deleted: true; id: string }>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const folderId = readParam(req.params.folderId);
        if (!folderId) throw AppError.badRequest("Folder ID is required");
        const result = await handleDeleteFolder(req.auth.userId, folderId);
        res.json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/items",
    validateBody(saveLibraryItemSchema),
    async (
      req: Request,
      res: Response<ApiSuccessResponse<LibraryItemDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const item = await handleSaveItem(
          req.auth.userId,
          req.body as SaveLibraryItemInput
        );
        res.status(201).json({ success: true, data: item });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/items/:itemId/move",
    validateBody(moveLibraryItemSchema),
    async (
      req: Request,
      res: Response<ApiSuccessResponse<LibraryItemDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const itemId = readParam(req.params.itemId);
        if (!itemId) throw AppError.badRequest("Item ID is required");
        const { folderId } = req.body as MoveLibraryItemInput;
        const item = await handleMoveItem(req.auth.userId, itemId, folderId);
        res.json({ success: true, data: item });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    "/items/:itemId",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<{ deleted: true; id: string }>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const itemId = readParam(req.params.itemId);
        if (!itemId) throw AppError.badRequest("Item ID is required");
        const result = await handleDeleteItem(req.auth.userId, itemId);
        res.json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
