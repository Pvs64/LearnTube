import {
  askQuestionSchema,
  indexEmbeddingsSchema,
  isValidYouTubeVideoId,
  type ApiSuccessResponse,
  type AskAiResponseDto,
  type AskQuestionInput,
  type ChatMessageDto,
  type ConversationDto,
  type IndexEmbeddingsInput,
  type ProcessingJobDto
} from "@learntube/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { AppError } from "../lib/errors";
import { validateBody } from "../middleware/validate";
import { TranscriptModel } from "../models";
import {
  createProcessingJobRecord,
  mapProcessingJobToDto,
  type JobQueueDispatcher
} from "../services/processing.service";
import {
  askQuestionWithRag,
  generateEmbeddingsForTranscript,
  getOwnedConversationMessages,
  listOwnedConversations,
  type RagAiProvider
} from "../services/ragChat.service";

export interface ChatRouterDeps {
  ragProvider: RagAiProvider;
  dispatcher: JobQueueDispatcher;
  askHandler?: (ownerId: string, input: AskQuestionInput) => Promise<AskAiResponseDto>;
  embedHandler?: (
    ownerId: string,
    input: IndexEmbeddingsInput
  ) => Promise<{ embeddedCount: number; totalChunks: number }>;
  listConversationsHandler?: (ownerId: string, videoId: string) => Promise<ConversationDto[]>;
  getMessagesHandler?: (ownerId: string, conversationId: string) => Promise<ChatMessageDto[]>;
}

function readParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function createChatRouter(deps: ChatRouterDeps): Router {
  const router = Router();

  const handleAsk =
    deps.askHandler ??
    ((ownerId: string, input: AskQuestionInput) =>
      askQuestionWithRag({ ownerId, input, provider: deps.ragProvider }));

  const handleEmbed =
    deps.embedHandler ??
    ((ownerId: string, input: IndexEmbeddingsInput) =>
      generateEmbeddingsForTranscript({
        ownerId,
        videoId: input.videoId,
        forceRegenerate: input.forceRegenerate,
        provider: deps.ragProvider
      }));

  const handleListConversations =
    deps.listConversationsHandler ??
    ((ownerId: string, videoId: string) => listOwnedConversations(ownerId, videoId));

  const handleGetMessages =
    deps.getMessagesHandler ??
    ((ownerId: string, conversationId: string) =>
      getOwnedConversationMessages(ownerId, conversationId));

  router.post(
    "/ask",
    validateBody(askQuestionSchema),
    async (
      req: Request,
      res: Response<ApiSuccessResponse<AskAiResponseDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const result = await handleAsk(req.auth.userId, req.body as AskQuestionInput);
        res.status(200).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/embeddings",
    validateBody(indexEmbeddingsSchema),
    async (
      req: Request,
      res: Response<ApiSuccessResponse<{ embeddedCount: number; totalChunks: number }>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const result = await handleEmbed(req.auth.userId, req.body as IndexEmbeddingsInput);
        res.status(200).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/embeddings/async",
    validateBody(indexEmbeddingsSchema),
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
        const input = req.body as IndexEmbeddingsInput;
        const transcript = await TranscriptModel.findOne({
          ownerId: req.auth.userId,
          videoId: input.videoId
        });
        if (!transcript) {
          throw AppError.notFound("Transcript must be acquired before queueing embeddings");
        }

        const jobRecord = await createProcessingJobRecord({
          userId: req.auth.userId,
          videoRef: String(transcript.videoRef),
          videoId: input.videoId,
          type: "embedding_generation"
        });

        const payload = {
          jobId: jobRecord.jobId,
          ownerId: req.auth.userId,
          videoId: input.videoId,
          forceRegenerate: input.forceRegenerate
        };
        jobRecord.payload = payload;
        await jobRecord.save();

        await deps.dispatcher.enqueueEmbeddingGeneration(payload);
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
    "/conversations/:videoId",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<ConversationDto[]>>,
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
        const conversations = await handleListConversations(req.auth.userId, videoId);
        res.json({ success: true, data: conversations });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/conversations/:conversationId/messages",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<ChatMessageDto[]>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const conversationId = readParam(req.params.conversationId);
        if (!conversationId) {
          throw AppError.badRequest("Conversation ID is required");
        }
        const messages = await handleGetMessages(req.auth.userId, conversationId);
        res.json({ success: true, data: messages });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
