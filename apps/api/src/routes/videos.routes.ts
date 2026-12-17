import {
  upsertVideoSchema,
  type ApiSuccessResponse,
  type UpsertVideoInput,
  type VideoDto
} from "@learntube/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { AppError } from "../lib/errors";
import { validateBody } from "../middleware/validate";
import {
  deleteOwnedVideoById,
  getOwnedVideoById,
  listUserVideos,
  upsertUserVideo
} from "../services/video.service";

export interface VideosRouterDeps {
  listVideos?: typeof listUserVideos;
  upsertVideo?: typeof upsertUserVideo;
  getVideoById?: typeof getOwnedVideoById;
  deleteVideoById?: typeof deleteOwnedVideoById;
}

function readParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function createVideosRouter(deps: VideosRouterDeps = {}): Router {
  const router = Router();
  const listVideos = deps.listVideos ?? listUserVideos;
  const upsertVideo = deps.upsertVideo ?? upsertUserVideo;
  const getVideoById = deps.getVideoById ?? getOwnedVideoById;
  const deleteVideoById = deps.deleteVideoById ?? deleteOwnedVideoById;

  router.get(
    "/",
    async (req: Request, res: Response<ApiSuccessResponse<VideoDto[]>>, next: NextFunction) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const videos = await listVideos(req.auth.userId);
        res.json({ success: true, data: videos });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/",
    validateBody(upsertVideoSchema),
    async (req: Request, res: Response<ApiSuccessResponse<VideoDto>>, next: NextFunction) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const input = req.body as UpsertVideoInput;
        const video = await upsertVideo(req.auth.userId, input);
        res.status(201).json({ success: true, data: video });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/:id",
    async (req: Request, res: Response<ApiSuccessResponse<VideoDto>>, next: NextFunction) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const id = readParam(req.params.id);
        if (!id) {
          next(AppError.badRequest("Video ID parameter is required"));
          return;
        }
        const video = await getVideoById(req.auth.userId, id);
        res.json({ success: true, data: video });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    "/:id",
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
        const id = readParam(req.params.id);
        if (!id) {
          next(AppError.badRequest("Video ID parameter is required"));
          return;
        }
        const result = await deleteVideoById(req.auth.userId, id);
        res.json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
