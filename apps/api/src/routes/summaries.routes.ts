import {
  generateSummarySchema,
  isValidYouTubeVideoId,
  outputLanguageSchema,
  summaryDepthSchema,
  type ApiSuccessResponse,
  type GenerateSummaryInput,
  type OutputLanguage,
  type ProcessingJobDto,
  type SummaryDepth,
  type SummaryDto
} from "@learntube/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { isValidObjectId } from "mongoose";
import { z } from "zod";
import { AppError } from "../lib/errors";
import { validateBody } from "../middleware/validate";
import { SummaryModel, TranscriptModel } from "../models";
import {
  createProcessingJobRecord,
  mapProcessingJobToDto,
  type JobQueueDispatcher
} from "../services/processing.service";
import {
  generateAndPersistSummary,
  mapSummaryToDto,
  type StudyMaterialAiProvider
} from "../services/studyMaterial.service";

export interface SummariesRouterDeps {
  studyProvider: StudyMaterialAiProvider;
  dispatcher: JobQueueDispatcher;
  generateSummaryHandler?: (ownerId: string, input: GenerateSummaryInput) => Promise<SummaryDto>;
  getSummaryHandler?: (
    ownerId: string,
    videoId: string,
    depth: SummaryDepth,
    language: OutputLanguage
  ) => Promise<SummaryDto | null>;
  toggleSaveHandler?: (ownerId: string, id: string, isSaved: boolean) => Promise<SummaryDto>;
}

const saveBodySchema = z.object({
  isSaved: z.boolean()
});

function readParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function createSummariesRouter(deps: SummariesRouterDeps): Router {
  const router = Router();

  const handleGenerate =
    deps.generateSummaryHandler ??
    ((ownerId: string, input: GenerateSummaryInput) =>
      generateAndPersistSummary({
        ownerId,
        input,
        provider: deps.studyProvider
      }));

  const handleGet =
    deps.getSummaryHandler ??
    (async (
      ownerId: string,
      videoId: string,
      depth: SummaryDepth,
      language: OutputLanguage
    ) => {
      const doc = await SummaryModel.findOne({ ownerId, videoId, depth, language });
      return doc ? mapSummaryToDto(doc) : null;
    });

  const handleToggleSave =
    deps.toggleSaveHandler ??
    (async (ownerId: string, id: string, isSaved: boolean) => {
      if (!isValidObjectId(id)) {
        throw AppError.badRequest("Invalid summary ID");
      }
      const doc = await SummaryModel.findById(id);
      if (!doc) {
        throw AppError.notFound("Summary not found");
      }
      if (String(doc.ownerId) !== ownerId) {
        throw AppError.forbidden("You do not have access to this summary");
      }
      doc.isSaved = isSaved;
      await doc.save();
      return mapSummaryToDto(doc);
    });

  router.post(
    "/generate",
    validateBody(generateSummarySchema),
    async (req: Request, res: Response<ApiSuccessResponse<SummaryDto>>, next: NextFunction) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const summary = await handleGenerate(req.auth.userId, req.body as GenerateSummaryInput);
        res.status(200).json({ success: true, data: summary });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/generate-async",
    validateBody(generateSummarySchema),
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
        const input = req.body as GenerateSummaryInput;
        const transcript = await TranscriptModel.findOne({
          ownerId: req.auth.userId,
          videoId: input.videoId
        });
        if (!transcript) {
          throw AppError.notFound("Transcript must be acquired before queueing summary generation");
        }

        const jobRecord = await createProcessingJobRecord({
          userId: req.auth.userId,
          videoRef: String(transcript.videoRef),
          videoId: input.videoId,
          type: "summary_generation"
        });

        const payload = {
          jobId: jobRecord.jobId,
          ownerId: req.auth.userId,
          videoId: input.videoId,
          depth: input.depth,
          language: input.language,
          forceRegenerate: input.forceRegenerate
        };
        jobRecord.payload = payload;
        await jobRecord.save();

        await deps.dispatcher.enqueueSummaryGeneration(payload);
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
    async (req: Request, res: Response<ApiSuccessResponse<SummaryDto>>, next: NextFunction) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const videoId = readParam(req.params.videoId);
        if (!isValidYouTubeVideoId(videoId)) {
          throw AppError.badRequest("Invalid YouTube video ID");
        }

        const depthParsed = summaryDepthSchema.safeParse(req.query.depth ?? "standard");
        if (!depthParsed.success) {
          throw AppError.badRequest("Invalid summary depth parameter");
        }

        const langParsed = outputLanguageSchema.safeParse(req.query.lang ?? "english");
        if (!langParsed.success) {
          throw AppError.badRequest("Query parameter 'lang' must be 'english' or 'hinglish'");
        }

        const summary = await handleGet(
          req.auth.userId,
          videoId,
          depthParsed.data,
          langParsed.data
        );
        if (!summary) {
          throw AppError.notFound("Summary not found for this video and depth");
        }
        res.json({ success: true, data: summary });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/:id/save",
    validateBody(saveBodySchema),
    async (req: Request, res: Response<ApiSuccessResponse<SummaryDto>>, next: NextFunction) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const id = readParam(req.params.id);
        if (!id) {
          throw AppError.badRequest("Summary ID is required");
        }
        const { isSaved } = req.body as { isSaved: boolean };
        const updated = await handleToggleSave(req.auth.userId, id, isSaved);
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
