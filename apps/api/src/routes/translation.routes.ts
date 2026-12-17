import {
  isValidYouTubeVideoId,
  outputLanguageSchema,
  translateSelectionSchema,
  translateTranscriptSchema,
  type ApiSuccessResponse,
  type OutputLanguage,
  type ProcessingJobDto,
  type TranslateSelectionInput,
  type TranslateSelectionResultDto,
  type TranslateTranscriptInput,
  type TranslationDto
} from "@learntube/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { AppError } from "../lib/errors";
import { validateBody } from "../middleware/validate";
import { TranscriptModel, TranslationModel } from "../models";
import {
  createProcessingJobRecord,
  mapProcessingJobToDto,
  type JobQueueDispatcher
} from "../services/processing.service";
import {
  mapTranslationToDto,
  translateAndPersistTranscript,
  translateSelectedSnippet,
  type LanguageModelProvider
} from "../services/translation.service";

export interface TranslationRouterDeps {
  languageProvider: LanguageModelProvider;
  dispatcher: JobQueueDispatcher;
  translateTranscriptHandler?: (
    ownerId: string,
    input: TranslateTranscriptInput
  ) => Promise<TranslationDto>;
  translateSelectionHandler?: (
    ownerId: string,
    input: TranslateSelectionInput
  ) => Promise<TranslateSelectionResultDto>;
  getTranslationHandler?: (
    ownerId: string,
    videoId: string,
    targetLanguage: OutputLanguage
  ) => Promise<TranslationDto | null>;
}

function readParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function createTranslationRouter(deps: TranslationRouterDeps): Router {
  const router = Router();

  const handleTranslateTranscript =
    deps.translateTranscriptHandler ??
    ((ownerId: string, input: TranslateTranscriptInput) =>
      translateAndPersistTranscript({
        ownerId,
        videoId: input.videoId,
        targetLanguage: input.targetLanguage,
        forceRegenerate: input.forceRegenerate,
        provider: deps.languageProvider
      }));

  const handleTranslateSelection =
    deps.translateSelectionHandler ??
    ((ownerId: string, input: TranslateSelectionInput) =>
      translateSelectedSnippet({
        ownerId,
        text: input.text,
        targetLanguage: input.targetLanguage,
        contextHint: input.contextHint,
        provider: deps.languageProvider
      }));

  const handleGetTranslation =
    deps.getTranslationHandler ??
    (async (ownerId: string, videoId: string, targetLanguage: OutputLanguage) => {
      const doc = await TranslationModel.findOne({ ownerId, videoId, targetLanguage });
      return doc ? mapTranslationToDto(doc) : null;
    });

  router.post(
    "/",
    validateBody(translateTranscriptSchema),
    async (
      req: Request,
      res: Response<ApiSuccessResponse<TranslationDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const translation = await handleTranslateTranscript(
          req.auth.userId,
          req.body as TranslateTranscriptInput
        );
        res.status(200).json({ success: true, data: translation });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/async",
    validateBody(translateTranscriptSchema),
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
        const input = req.body as TranslateTranscriptInput;
        const transcript = await TranscriptModel.findOne({
          ownerId: req.auth.userId,
          videoId: input.videoId
        });
        if (!transcript) {
          throw AppError.notFound("Transcript must be acquired before queueing translation");
        }

        const jobRecord = await createProcessingJobRecord({
          userId: req.auth.userId,
          videoRef: String(transcript.videoRef),
          videoId: input.videoId,
          type: "transcript_translation"
        });

        const payload = {
          jobId: jobRecord.jobId,
          ownerId: req.auth.userId,
          videoId: input.videoId,
          targetLanguage: input.targetLanguage,
          forceRegenerate: input.forceRegenerate
        };
        jobRecord.payload = payload;
        await jobRecord.save();

        await deps.dispatcher.enqueueTranscriptTranslation(payload);
        res.status(202).json({
          success: true,
          data: { job: mapProcessingJobToDto(jobRecord) }
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/selection",
    validateBody(translateSelectionSchema),
    async (
      req: Request,
      res: Response<ApiSuccessResponse<TranslateSelectionResultDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const result = await handleTranslateSelection(
          req.auth.userId,
          req.body as TranslateSelectionInput
        );
        res.json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/:videoId",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<TranslationDto>>,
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

        const langParam = outputLanguageSchema.safeParse(req.query.lang ?? "english");
        if (!langParam.success) {
          throw AppError.badRequest("Query parameter 'lang' must be 'english' or 'hinglish'");
        }

        const translation = await handleGetTranslation(
          req.auth.userId,
          videoId,
          langParam.data
        );
        if (!translation) {
          throw AppError.notFound("Translation not found for this video and language");
        }

        res.json({ success: true, data: translation });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
