import {
  generateFlashcardsSchema,
  isValidYouTubeVideoId,
  outputLanguageSchema,
  updateFlashcardSchema,
  type ApiSuccessResponse,
  type FlashcardDto,
  type FlashcardSetDto,
  type GenerateFlashcardsInput,
  type OutputLanguage,
  type ProcessingJobDto,
  type UpdateFlashcardInput
} from "@learntube/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { AppError } from "../lib/errors";
import { validateBody } from "../middleware/validate";
import { TranscriptModel } from "../models";
import {
  createProcessingJobRecord,
  mapProcessingJobToDto,
  type JobQueueDispatcher
} from "../services/processing.service";
import {
  generateAndPersistFlashcards,
  getOwnedFlashcardSet,
  toggleFlashcardSetSaved,
  updateOwnedFlashcard,
  type RevisionAiProvider
} from "../services/revision.service";

export interface FlashcardsRouterDeps {
  revisionProvider: RevisionAiProvider;
  dispatcher: JobQueueDispatcher;
  generateHandler?: (
    ownerId: string,
    input: GenerateFlashcardsInput
  ) => Promise<FlashcardSetDto>;
  getSetHandler?: (
    ownerId: string,
    videoId: string,
    language: OutputLanguage
  ) => Promise<FlashcardSetDto | null>;
  updateCardHandler?: (
    ownerId: string,
    cardId: string,
    input: UpdateFlashcardInput
  ) => Promise<FlashcardDto>;
  toggleSaveSetHandler?: (
    ownerId: string,
    setId: string,
    isSaved: boolean
  ) => Promise<FlashcardSetDto>;
}

const saveSchema = z.object({ isSaved: z.boolean() });

function readParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function createFlashcardsRouter(deps: FlashcardsRouterDeps): Router {
  const router = Router();

  const handleGenerate =
    deps.generateHandler ??
    ((ownerId: string, input: GenerateFlashcardsInput) =>
      generateAndPersistFlashcards({
        ownerId,
        input,
        provider: deps.revisionProvider
      }));

  const handleGetSet =
    deps.getSetHandler ??
    ((ownerId: string, videoId: string, language: OutputLanguage) =>
      getOwnedFlashcardSet(ownerId, videoId, language));

  const handleUpdateCard =
    deps.updateCardHandler ??
    ((ownerId: string, cardId: string, input: UpdateFlashcardInput) =>
      updateOwnedFlashcard(ownerId, cardId, input));

  const handleToggleSaveSet =
    deps.toggleSaveSetHandler ??
    ((ownerId: string, setId: string, isSaved: boolean) =>
      toggleFlashcardSetSaved(ownerId, setId, isSaved));

  router.post(
    "/generate",
    validateBody(generateFlashcardsSchema),
    async (
      req: Request,
      res: Response<ApiSuccessResponse<FlashcardSetDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const setDto = await handleGenerate(
          req.auth.userId,
          req.body as GenerateFlashcardsInput
        );
        res.status(200).json({ success: true, data: setDto });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/generate-async",
    validateBody(generateFlashcardsSchema),
    async (
      req: Request,
      res: Response<ApiSuccessResponse<{ job: ProcessingJobDto }>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const input = req.body as GenerateFlashcardsInput;
        const transcript = await TranscriptModel.findOne({
          ownerId: req.auth.userId,
          videoId: input.videoId
        });
        if (!transcript) {
          throw AppError.notFound("Transcript must be acquired before queueing flashcards");
        }

        const jobRecord = await createProcessingJobRecord({
          userId: req.auth.userId,
          videoRef: String(transcript.videoRef),
          videoId: input.videoId,
          type: "flashcard_generation"
        });

        const payload = {
          jobId: jobRecord.jobId,
          ownerId: req.auth.userId,
          videoId: input.videoId,
          language: input.language,
          count: input.count,
          difficulty: input.difficulty,
          forceRegenerate: input.forceRegenerate
        };
        jobRecord.payload = payload;
        await jobRecord.save();

        await deps.dispatcher.enqueueFlashcardGeneration(payload);
        res.status(202).json({
          success: true,
          data: { job: mapProcessingJobToDto(jobRecord) }
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/:videoId",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<FlashcardSetDto>>,
      next: NextFunction
    ) => {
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

        const setDto = await handleGetSet(req.auth.userId, videoId, langParsed.data);
        if (!setDto) {
          throw AppError.notFound("Flashcard set not found for this video and language");
        }
        res.json({ success: true, data: setDto });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/cards/:cardId",
    validateBody(updateFlashcardSchema),
    async (
      req: Request,
      res: Response<ApiSuccessResponse<FlashcardDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const cardId = readParam(req.params.cardId);
        if (!cardId) {
          throw AppError.badRequest("Flashcard ID is required");
        }
        const updated = await handleUpdateCard(
          req.auth.userId,
          cardId,
          req.body as UpdateFlashcardInput
        );
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/sets/:setId/save",
    validateBody(saveSchema),
    async (
      req: Request,
      res: Response<ApiSuccessResponse<FlashcardSetDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const setId = readParam(req.params.setId);
        if (!setId) {
          throw AppError.badRequest("Flashcard set ID is required");
        }
        const { isSaved } = req.body as { isSaved: boolean };
        const updated = await handleToggleSaveSet(req.auth.userId, setId, isSaved);
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
