import { randomUUID } from "node:crypto";
import {
  MAX_AUDIO_UPLOAD_BYTES,
  SUPPORTED_AUDIO_MIME_TYPES,
  buildYouTubeWatchUrl,
  fetchLicensedTranscriptSchema,
  isValidYouTubeVideoId,
  parseTranscriptByFormat,
  searchTranscriptSegments,
  uploadTextTranscriptSchema,
  type ApiSuccessResponse,
  type FetchLicensedTranscriptInput,
  type ProcessingJobDto,
  type TranscriptDto,
  type TranscriptSearchMatch,
  type UploadTextTranscriptInput
} from "@learntube/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { AppError } from "../lib/errors";
import { validateBody } from "../middleware/validate";
import { TranscriptSourceModel, VideoModel } from "../models";
import type { LicensedTranscriptProvider } from "../services/licensedTranscript.service";
import {
  createProcessingJobRecord,
  mapProcessingJobToDto,
  type JobQueueDispatcher
} from "../services/processing.service";
import type { TempAudioStorage } from "../services/storage.service";
import {
  getOwnedTranscriptByVideoId,
  persistProcessedTranscript
} from "../services/transcriptPipeline.service";
import { validateAudioMagicBytes } from "../services/transcription.service";
import { upsertUserVideo } from "../services/video.service";

export interface TranscriptsRouterDeps {
  storage: TempAudioStorage;
  licensedProvider: LicensedTranscriptProvider;
  dispatcher: JobQueueDispatcher;
  retentionHours?: number;
  uploadTextHandler?: (
    ownerId: string,
    input: UploadTextTranscriptInput
  ) => Promise<TranscriptDto>;
  fetchLicensedHandler?: (
    ownerId: string,
    input: FetchLicensedTranscriptInput
  ) => Promise<TranscriptDto>;
  getTranscriptHandler?: (ownerId: string, videoId: string) => Promise<TranscriptDto | null>;
}

const SUPPORTED_MIME_SET = new Set<string>(SUPPORTED_AUDIO_MIME_TYPES);

function readParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function createTranscriptsRouter(deps: TranscriptsRouterDeps): Router {
  const router = Router();
  const retentionHours = deps.retentionHours ?? 24;

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_AUDIO_UPLOAD_BYTES }
  });

  const handleUploadText =
    deps.uploadTextHandler ??
    (async (ownerId: string, input: UploadTextTranscriptInput): Promise<TranscriptDto> => {
      const segments = parseTranscriptByFormat(input.content, input.format);
      if (segments.length === 0) {
        throw AppError.badRequest("Could not extract any transcript lines from provided content");
      }

      const videoDto = await upsertUserVideo(ownerId, {
        videoId: input.videoId,
        url: input.url ?? buildYouTubeWatchUrl(input.videoId),
        title: input.title ?? `YouTube Video ${input.videoId}`,
        isShorts: false
      });

      const sourceDoc = await TranscriptSourceModel.create({
        ownerId,
        videoRef: videoDto.id,
        kind: "upload_text",
        authorizedByUser: true
      });

      return persistProcessedTranscript({
        ownerId,
        videoRef: videoDto.id,
        sourceRef: sourceDoc._id,
        videoId: input.videoId,
        source: "upload_text",
        language: input.language,
        segments,
        rawAudioDeleted: true
      });
    });

  const handleFetchLicensed =
    deps.fetchLicensedHandler ??
    (async (ownerId: string, input: FetchLicensedTranscriptInput): Promise<TranscriptDto> => {
      const canonicalUrl = input.url ?? buildYouTubeWatchUrl(input.videoId);
      const result = await deps.licensedProvider.fetchTranscript({
        videoId: input.videoId,
        url: canonicalUrl,
        preferredLanguage: input.preferredLanguage
      });

      const existingVideo = await VideoModel.findOne({ ownerId, videoId: input.videoId });
      const videoDto = await upsertUserVideo(ownerId, {
        videoId: input.videoId,
        url: canonicalUrl,
        title: input.title ?? existingVideo?.title ?? result.videoTitle ?? `YouTube Video ${input.videoId}`,
        channelName: existingVideo?.channelName,
        isShorts: existingVideo?.isShorts ?? false
      });

      const sourceDoc = await TranscriptSourceModel.create({
        ownerId,
        videoRef: videoDto.id,
        kind: "licensed_provider",
        providerName: result.providerName,
        authorizedByUser: true
      });

      return persistProcessedTranscript({
        ownerId,
        videoRef: videoDto.id,
        sourceRef: sourceDoc._id,
        videoId: input.videoId,
        source: "licensed_provider",
        language: result.language,
        segments: result.segments,
        rawAudioDeleted: true
      });
    });

  const handleGetTranscript =
    deps.getTranscriptHandler ??
    ((ownerId: string, videoId: string) => getOwnedTranscriptByVideoId(ownerId, videoId));

  // Route A: User-uploaded or pasted text/SRT/VTT transcript
  router.post(
    "/upload-text",
    validateBody(uploadTextTranscriptSchema),
    async (req: Request, res: Response<ApiSuccessResponse<TranscriptDto>>, next: NextFunction) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const transcript = await handleUploadText(
          req.auth.userId,
          req.body as UploadTextTranscriptInput
        );
        res.status(201).json({ success: true, data: transcript });
      } catch (err) {
        next(err);
      }
    }
  );

  // Route A: User-uploaded authorized audio file (async background processing)
  router.post(
    "/upload-audio",
    upload.single("audio"),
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
        const file = req.file;
        if (!file) {
          throw AppError.badRequest("Audio file field 'audio' is required");
        }
        if (!SUPPORTED_MIME_SET.has(file.mimetype)) {
          throw AppError.badRequest(`Unsupported audio MIME type: ${file.mimetype}`);
        }
        if (!validateAudioMagicBytes(file.buffer)) {
          throw AppError.badRequest(
            "Uploaded file signature does not match a valid supported audio format"
          );
        }

        const body = req.body as Record<string, unknown>;
        const videoId = typeof body.videoId === "string" ? body.videoId.trim() : "";
        if (!isValidYouTubeVideoId(videoId)) {
          throw AppError.badRequest("Must provide a valid 11-character YouTube videoId");
        }

        const authorized = body.authorized === true || body.authorized === "true";
        if (!authorized) {
          throw AppError.badRequest("You must confirm authorization to process this audio file");
        }

        const title =
          typeof body.title === "string" && body.title.trim().length > 0
            ? body.title.trim()
            : `YouTube Video ${videoId}`;
        const languageHint =
          typeof body.language === "string" && body.language.trim().length > 0
            ? body.language.trim()
            : undefined;

        const videoDto = await upsertUserVideo(req.auth.userId, {
          videoId,
          url: buildYouTubeWatchUrl(videoId),
          title,
          isShorts: false
        });

        const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
        const tempStorageKey = `uploads/${req.auth.userId}/${videoId}/${randomUUID()}-${safeName}`;
        await deps.storage.putObject(tempStorageKey, file.buffer, file.mimetype);

        const retentionExpiresAt = new Date(Date.now() + retentionHours * 60 * 60 * 1000);
        const sourceDoc = await TranscriptSourceModel.create({
          ownerId: req.auth.userId,
          videoRef: videoDto.id,
          kind: "upload_audio",
          authorizedByUser: true,
          originalFileName: file.originalname,
          mimeType: file.mimetype,
          fileSizeBytes: file.size,
          tempStorageKey,
          retentionExpiresAt
        });

        const jobRecord = await createProcessingJobRecord({
          userId: req.auth.userId,
          videoRef: videoDto.id,
          videoId,
          type: "audio_transcription"
        });

        const payload = {
          jobId: jobRecord.jobId,
          ownerId: req.auth.userId,
          videoRef: videoDto.id,
          videoId,
          sourceRef: String(sourceDoc._id),
          tempStorageKey,
          mimeType: file.mimetype,
          fileName: safeName,
          ...(languageHint ? { languageHint } : {})
        };
        jobRecord.payload = payload;
        await jobRecord.save();

        await deps.dispatcher.enqueueAudioTranscription(payload);

        res.status(202).json({
          success: true,
          data: { job: mapProcessingJobToDto(jobRecord) }
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Route B: Licensed third-party transcript provider
  router.post(
    "/fetch-licensed",
    validateBody(fetchLicensedTranscriptSchema),
    async (req: Request, res: Response<ApiSuccessResponse<TranscriptDto>>, next: NextFunction) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const transcript = await handleFetchLicensed(
          req.auth.userId,
          req.body as FetchLicensedTranscriptInput
        );
        res.status(201).json({ success: true, data: transcript });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/:videoId",
    async (req: Request, res: Response<ApiSuccessResponse<TranscriptDto>>, next: NextFunction) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const videoId = readParam(req.params.videoId);
        if (!isValidYouTubeVideoId(videoId)) {
          throw AppError.badRequest("Invalid YouTube video ID");
        }
        const transcript = await handleGetTranscript(req.auth.userId, videoId);
        if (!transcript) {
          throw AppError.notFound("Transcript not found for this video");
        }
        res.json({ success: true, data: transcript });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/:videoId/search",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<TranscriptSearchMatch[]>>,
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
        const query = typeof req.query.q === "string" ? req.query.q : "";
        if (!query.trim()) {
          throw AppError.badRequest("Search query parameter 'q' is required");
        }

        const transcript = await handleGetTranscript(req.auth.userId, videoId);
        if (!transcript) {
          throw AppError.notFound("Transcript not found for this video");
        }

        const matches = searchTranscriptSegments(transcript.segments, query);
        res.json({ success: true, data: matches });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
