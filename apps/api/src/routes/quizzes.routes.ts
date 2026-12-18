import {
  generateQuizSchema,
  isValidYouTubeVideoId,
  outputLanguageSchema,
  submitQuizSchema,
  type ApiSuccessResponse,
  type GenerateQuizInput,
  type OutputLanguage,
  type ProcessingJobDto,
  type QuizAttemptDto,
  type QuizDto,
  type SubmitQuizInput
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
  generateAndPersistQuiz,
  getLatestOwnedQuiz,
  listOwnedQuizAttempts,
  submitOwnedQuizAttempt,
  type RevisionAiProvider
} from "../services/revision.service";

export interface QuizzesRouterDeps {
  revisionProvider: RevisionAiProvider;
  dispatcher: JobQueueDispatcher;
  generateHandler?: (ownerId: string, input: GenerateQuizInput) => Promise<QuizDto>;
  getQuizHandler?: (
    ownerId: string,
    videoId: string,
    language: OutputLanguage
  ) => Promise<QuizDto | null>;
  submitHandler?: (
    ownerId: string,
    quizId: string,
    input: SubmitQuizInput
  ) => Promise<QuizAttemptDto>;
  listAttemptsHandler?: (ownerId: string, videoId: string) => Promise<QuizAttemptDto[]>;
}

function readParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function createQuizzesRouter(deps: QuizzesRouterDeps): Router {
  const router = Router();

  const handleGenerate =
    deps.generateHandler ??
    ((ownerId: string, input: GenerateQuizInput) =>
      generateAndPersistQuiz({
        ownerId,
        input,
        provider: deps.revisionProvider
      }));

  const handleGetQuiz =
    deps.getQuizHandler ??
    ((ownerId: string, videoId: string, language: OutputLanguage) =>
      getLatestOwnedQuiz(ownerId, videoId, language));

  const handleSubmit =
    deps.submitHandler ??
    ((ownerId: string, quizId: string, input: SubmitQuizInput) =>
      submitOwnedQuizAttempt(ownerId, quizId, input));

  const handleListAttempts =
    deps.listAttemptsHandler ??
    ((ownerId: string, videoId: string) => listOwnedQuizAttempts(ownerId, videoId));

  router.post(
    "/generate",
    validateBody(generateQuizSchema),
    async (req: Request, res: Response<ApiSuccessResponse<QuizDto>>, next: NextFunction) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const quiz = await handleGenerate(req.auth.userId, req.body as GenerateQuizInput);
        res.status(200).json({ success: true, data: quiz });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/generate-async",
    validateBody(generateQuizSchema),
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
        const input = req.body as GenerateQuizInput;
        const transcript = await TranscriptModel.findOne({
          ownerId: req.auth.userId,
          videoId: input.videoId
        });
        if (!transcript) {
          throw AppError.notFound("Transcript must be acquired before queueing quiz generation");
        }

        const jobRecord = await createProcessingJobRecord({
          userId: req.auth.userId,
          videoRef: String(transcript.videoRef),
          videoId: input.videoId,
          type: "quiz_generation"
        });

        const payload = {
          jobId: jobRecord.jobId,
          ownerId: req.auth.userId,
          videoId: input.videoId,
          language: input.language,
          questionCount: input.questionCount,
          difficulty: input.difficulty,
          topicFilter: input.topicFilter,
          forceRegenerate: input.forceRegenerate
        };
        jobRecord.payload = payload;
        await jobRecord.save();

        await deps.dispatcher.enqueueQuizGeneration(payload);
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
    "/:videoId/attempts",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<QuizAttemptDto[]>>,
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
        const attempts = await handleListAttempts(req.auth.userId, videoId);
        res.json({ success: true, data: attempts });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/:videoId",
    async (req: Request, res: Response<ApiSuccessResponse<QuizDto>>, next: NextFunction) => {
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

        const quiz = await handleGetQuiz(req.auth.userId, videoId, langParsed.data);
        if (!quiz) {
          throw AppError.notFound("Quiz not found for this video and language");
        }
        res.json({ success: true, data: quiz });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/:quizId/submit",
    validateBody(submitQuizSchema),
    async (
      req: Request,
      res: Response<ApiSuccessResponse<QuizAttemptDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const quizId = readParam(req.params.quizId);
        if (!quizId) {
          throw AppError.badRequest("Quiz ID is required");
        }
        const attempt = await handleSubmit(
          req.auth.userId,
          quizId,
          req.body as SubmitQuizInput
        );
        res.status(201).json({ success: true, data: attempt });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
