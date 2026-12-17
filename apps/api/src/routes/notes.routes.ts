import {
  generateNotesSchema,
  isValidYouTubeVideoId,
  outputLanguageSchema,
  updateNotesSchema,
  type ApiSuccessResponse,
  type GenerateNotesInput,
  type NotesDto,
  type OutputLanguage,
  type UpdateNotesInput
} from "@learntube/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { AppError } from "../lib/errors";
import { validateBody } from "../middleware/validate";
import { NotesModel } from "../models";
import {
  generateAndPersistNotes,
  mapNotesToDto,
  updateOwnedNotes,
  type StudyMaterialAiProvider
} from "../services/studyMaterial.service";

export interface NotesRouterDeps {
  studyProvider: StudyMaterialAiProvider;
  generateNotesHandler?: (ownerId: string, input: GenerateNotesInput) => Promise<NotesDto>;
  getNotesHandler?: (
    ownerId: string,
    videoId: string,
    language: OutputLanguage
  ) => Promise<NotesDto | null>;
  updateNotesHandler?: (
    ownerId: string,
    videoId: string,
    language: OutputLanguage,
    input: UpdateNotesInput
  ) => Promise<NotesDto>;
}

function readParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function createNotesRouter(deps: NotesRouterDeps): Router {
  const router = Router();

  const handleGenerate =
    deps.generateNotesHandler ??
    ((ownerId: string, input: GenerateNotesInput) =>
      generateAndPersistNotes({
        ownerId,
        input,
        provider: deps.studyProvider
      }));

  const handleGet =
    deps.getNotesHandler ??
    (async (ownerId: string, videoId: string, language: OutputLanguage) => {
      const doc = await NotesModel.findOne({ ownerId, videoId, language });
      return doc ? mapNotesToDto(doc) : null;
    });

  const handleUpdate =
    deps.updateNotesHandler ??
    ((ownerId: string, videoId: string, language: OutputLanguage, input: UpdateNotesInput) =>
      updateOwnedNotes(ownerId, videoId, language, input));

  router.post(
    "/generate",
    validateBody(generateNotesSchema),
    async (req: Request, res: Response<ApiSuccessResponse<NotesDto>>, next: NextFunction) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const notes = await handleGenerate(req.auth.userId, req.body as GenerateNotesInput);
        res.status(200).json({ success: true, data: notes });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/:videoId",
    async (req: Request, res: Response<ApiSuccessResponse<NotesDto>>, next: NextFunction) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const videoId = readParam(req.params.videoId);
        if (!isValidYouTubeVideoId(videoId)) {
          throw AppError.badRequest("Invalid YouTube video ID");
        }

        const langParsed = outputLanguageSchema.safeParse(req.query.lang ?? "english");
        if (!langParsed.success) {
          throw AppError.badRequest("Query parameter 'lang' must be 'english' or 'hinglish'");
        }

        const notes = await handleGet(req.auth.userId, videoId, langParsed.data);
        if (!notes) {
          throw AppError.notFound("Notes not found for this video and language");
        }

        res.json({ success: true, data: notes });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/:videoId",
    validateBody(updateNotesSchema),
    async (req: Request, res: Response<ApiSuccessResponse<NotesDto>>, next: NextFunction) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const videoId = readParam(req.params.videoId);
        if (!isValidYouTubeVideoId(videoId)) {
          throw AppError.badRequest("Invalid YouTube video ID");
        }

        const langParsed = outputLanguageSchema.safeParse(req.query.lang ?? "english");
        if (!langParsed.success) {
          throw AppError.badRequest("Query parameter 'lang' must be 'english' or 'hinglish'");
        }

        const updated = await handleUpdate(
          req.auth.userId,
          videoId,
          langParsed.data,
          req.body as UpdateNotesInput
        );
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
