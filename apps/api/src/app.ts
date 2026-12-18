import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import type { ApiEnv } from "./config/env";
import {
  createClerkTokenVerifier,
  createRequireAuthMiddleware,
  type TokenVerifier
} from "./middleware/auth";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { createDuplicateRequestGuard } from "./middleware/idempotency";
import { createQuotaMiddleware, resolveDefaultQuotaChecker, type QuotaChecker } from "./middleware/quota";
import { createRateLimiter } from "./middleware/rateLimit";
import { requestLogger } from "./middleware/requestLogger";
import { createAnalyticsRouter, type AnalyticsRouterDeps } from "./routes/analytics.routes";
import { createChatRouter, type ChatRouterDeps } from "./routes/chat.routes";
import { createExportsRouter, type ExportsRouterDeps } from "./routes/exports.routes";
import {
  createFlashcardsRouter,
  type FlashcardsRouterDeps
} from "./routes/flashcards.routes";
import { createHealthRouter } from "./routes/health.routes";
import { createLibraryRouter, type LibraryRouterDeps } from "./routes/library.routes";
import { createNotesRouter, type NotesRouterDeps } from "./routes/notes.routes";
import {
  createProcessingRouter,
  type ProcessingRouterDeps
} from "./routes/processing.routes";
import { createQuizzesRouter, type QuizzesRouterDeps } from "./routes/quizzes.routes";
import {
  createSubscriptionsRouter,
  type SubscriptionsRouterDeps
} from "./routes/subscriptions.routes";
import { createSummariesRouter, type SummariesRouterDeps } from "./routes/summaries.routes";
import {
  createTranscriptsRouter,
  type TranscriptsRouterDeps
} from "./routes/transcripts.routes";
import {
  createTranslationRouter,
  type TranslationRouterDeps
} from "./routes/translation.routes";
import { createUsageRouter, type UsageRouterDeps } from "./routes/usage.routes";
import { createUsersRouter, type UsersRouterDeps } from "./routes/users.routes";
import { createVideosRouter, type VideosRouterDeps } from "./routes/videos.routes";
import { createWebhooksRouter, type WebhooksRouterDeps } from "./routes/webhooks.routes";
import { createPaymentGateway } from "./services/billing.service";
import { createLicensedTranscriptProvider } from "./services/licensedTranscript.service";
import { createJobQueueDispatcher } from "./services/processing.service";
import { createRagAiProvider } from "./services/ragChat.service";
import { createRevisionAiProvider } from "./services/revision.service";
import { createTempAudioStorage } from "./services/storage.service";
import { createStudyMaterialAiProvider } from "./services/studyMaterial.service";
import { createSpeechToTextProvider } from "./services/transcription.service";
import { createLanguageModelProvider } from "./services/translation.service";
import type { syncAuthenticatedUser } from "./services/user.service";

export interface CreateAppOptions {
  env: ApiEnv;
  verifyBearerToken?: TokenVerifier;
  syncUser?: typeof syncAuthenticatedUser;
  usersRouterDeps?: UsersRouterDeps;
  videosRouterDeps?: VideosRouterDeps;
  transcriptsRouterDeps?: Partial<TranscriptsRouterDeps>;
  translationRouterDeps?: Partial<TranslationRouterDeps>;
  summariesRouterDeps?: Partial<SummariesRouterDeps>;
  notesRouterDeps?: Partial<NotesRouterDeps>;
  chatRouterDeps?: Partial<ChatRouterDeps>;
  flashcardsRouterDeps?: Partial<FlashcardsRouterDeps>;
  quizzesRouterDeps?: Partial<QuizzesRouterDeps>;
  libraryRouterDeps?: LibraryRouterDeps;
  subscriptionsRouterDeps?: Partial<SubscriptionsRouterDeps>;
  usageRouterDeps?: UsageRouterDeps;
  analyticsRouterDeps?: AnalyticsRouterDeps;
  exportsRouterDeps?: ExportsRouterDeps;
  webhooksRouterDeps?: Partial<WebhooksRouterDeps>;
  processingRouterDeps?: Partial<ProcessingRouterDeps>;
  quotaChecker?: QuotaChecker;
  rateLimitMax?: number;
  enableDuplicateGuard?: boolean;
}

export function createApp(options: CreateAppOptions): Express {
  const app = express();
  const allowedOrigins = new Set(options.env.corsOriginsList);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.has(origin) || allowedOrigins.has("*")) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true
    })
  );

  // Mount webhooks BEFORE express.json() so Stripe/Razorpay HMAC checks use raw request bytes.
  app.use(
    "/api/webhooks",
    createWebhooksRouter({
      env: options.env,
      ...options.webhooksRouterDeps
    })
  );

  app.use(express.json({ limit: "2mb" }));
  app.use(requestLogger);

  const quotaChecker = resolveDefaultQuotaChecker(options.env.NODE_ENV, options.quotaChecker);
  const apiRateLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: options.rateLimitMax ?? 120,
    keyPrefix: "api"
  });
  const duplicateGuard =
    options.enableDuplicateGuard === false
      ? (_req: express.Request, _res: express.Response, next: express.NextFunction) => next()
      : createDuplicateRequestGuard(4000);

  const requireAuth = createRequireAuthMiddleware({
    verifyBearerToken: options.verifyBearerToken ?? createClerkTokenVerifier(options.env),
    syncUser: options.syncUser
  });

  const storage = options.transcriptsRouterDeps?.storage ?? createTempAudioStorage(options.env);
  const licensedProvider =
    options.transcriptsRouterDeps?.licensedProvider ??
    createLicensedTranscriptProvider(options.env);
  const sttProvider = createSpeechToTextProvider(options.env);
  const languageProvider =
    options.translationRouterDeps?.languageProvider ?? createLanguageModelProvider(options.env);
  const studyProvider =
    options.summariesRouterDeps?.studyProvider ??
    options.notesRouterDeps?.studyProvider ??
    createStudyMaterialAiProvider(options.env);
  const ragProvider = options.chatRouterDeps?.ragProvider ?? createRagAiProvider(options.env);
  const revisionProvider =
    options.flashcardsRouterDeps?.revisionProvider ??
    options.quizzesRouterDeps?.revisionProvider ??
    createRevisionAiProvider(options.env);
  const dispatcher =
    options.transcriptsRouterDeps?.dispatcher ??
    options.translationRouterDeps?.dispatcher ??
    options.summariesRouterDeps?.dispatcher ??
    options.chatRouterDeps?.dispatcher ??
    options.flashcardsRouterDeps?.dispatcher ??
    options.quizzesRouterDeps?.dispatcher ??
    options.processingRouterDeps?.dispatcher ??
    createJobQueueDispatcher({
      env: options.env,
      storage,
      sttProvider,
      languageProvider,
      studyProvider,
      ragProvider,
      revisionProvider
    });

  app.use("/api/health", createHealthRouter());
  app.use("/api/users", requireAuth, apiRateLimiter, createUsersRouter(options.usersRouterDeps));
  app.use("/api/videos", requireAuth, apiRateLimiter, createVideosRouter(options.videosRouterDeps));
  app.use(
    "/api/transcripts",
    requireAuth,
    apiRateLimiter,
    (req, res, next) => {
      if (req.method === "POST") {
        return createQuotaMiddleware("transcripts", quotaChecker)(req, res, next);
      }
      next();
    },
    createTranscriptsRouter({
      storage,
      licensedProvider,
      dispatcher,
      retentionHours: options.env.AUDIO_RETENTION_HOURS,
      ...options.transcriptsRouterDeps
    })
  );
  app.use(
    "/api/translation",
    requireAuth,
    apiRateLimiter,
    createTranslationRouter({
      languageProvider,
      dispatcher,
      ...options.translationRouterDeps
    })
  );
  app.use(
    "/api/summaries",
    requireAuth,
    apiRateLimiter,
    duplicateGuard,
    (req, res, next) => {
      if (req.method === "POST" && req.path.startsWith("/generate")) {
        return createQuotaMiddleware("summaries", quotaChecker)(req, res, next);
      }
      next();
    },
    createSummariesRouter({
      studyProvider,
      dispatcher,
      ...options.summariesRouterDeps
    })
  );
  app.use(
    "/api/notes",
    requireAuth,
    apiRateLimiter,
    duplicateGuard,
    createNotesRouter({
      studyProvider,
      ...options.notesRouterDeps
    })
  );
  app.use(
    "/api/chat",
    requireAuth,
    apiRateLimiter,
    duplicateGuard,
    (req, res, next) => {
      if (req.method === "POST" && req.path === "/ask") {
        return createQuotaMiddleware("askAiQuestions", quotaChecker)(req, res, next);
      }
      next();
    },
    createChatRouter({
      ragProvider,
      dispatcher,
      ...options.chatRouterDeps
    })
  );
  app.use(
    "/api/flashcards",
    requireAuth,
    apiRateLimiter,
    duplicateGuard,
    (req, res, next) => {
      if (req.method === "POST" && req.path.startsWith("/generate")) {
        return createQuotaMiddleware("flashcardSets", quotaChecker)(req, res, next);
      }
      next();
    },
    createFlashcardsRouter({
      revisionProvider,
      dispatcher,
      ...options.flashcardsRouterDeps
    })
  );
  app.use(
    "/api/quizzes",
    requireAuth,
    apiRateLimiter,
    duplicateGuard,
    (req, res, next) => {
      if (req.method === "POST" && req.path.startsWith("/generate")) {
        return createQuotaMiddleware("quizzes", quotaChecker)(req, res, next);
      }
      next();
    },
    createQuizzesRouter({
      revisionProvider,
      dispatcher,
      ...options.quizzesRouterDeps
    })
  );
  app.use("/api/library", requireAuth, apiRateLimiter, createLibraryRouter(options.libraryRouterDeps));
  app.use(
    "/api/subscriptions",
    requireAuth,
    createSubscriptionsRouter({
      env: options.env,
      gateway: options.subscriptionsRouterDeps?.gateway ?? createPaymentGateway(options.env),
      ...options.subscriptionsRouterDeps
    })
  );
  app.use("/api/usage", requireAuth, createUsageRouter(options.usageRouterDeps));
  app.use("/api/analytics", requireAuth, createAnalyticsRouter(options.analyticsRouterDeps));
  app.use("/api/exports", requireAuth, createExportsRouter(options.exportsRouterDeps));
  app.use(
    "/api/processing",
    requireAuth,
    createProcessingRouter({
      dispatcher,
      ...options.processingRouterDeps
    })
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
