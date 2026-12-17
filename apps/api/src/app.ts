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
import { requestLogger } from "./middleware/requestLogger";
import { createHealthRouter } from "./routes/health.routes";
import {
  createProcessingRouter,
  type ProcessingRouterDeps
} from "./routes/processing.routes";
import {
  createTranscriptsRouter,
  type TranscriptsRouterDeps
} from "./routes/transcripts.routes";
import {
  createTranslationRouter,
  type TranslationRouterDeps
} from "./routes/translation.routes";
import { createUsersRouter, type UsersRouterDeps } from "./routes/users.routes";
import { createVideosRouter, type VideosRouterDeps } from "./routes/videos.routes";
import { createLicensedTranscriptProvider } from "./services/licensedTranscript.service";
import { createJobQueueDispatcher } from "./services/processing.service";
import { createTempAudioStorage } from "./services/storage.service";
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
  processingRouterDeps?: Partial<ProcessingRouterDeps>;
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
  app.use(express.json({ limit: "2mb" }));
  app.use(requestLogger);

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
  const dispatcher =
    options.transcriptsRouterDeps?.dispatcher ??
    options.translationRouterDeps?.dispatcher ??
    options.processingRouterDeps?.dispatcher ??
    createJobQueueDispatcher({
      env: options.env,
      storage,
      sttProvider,
      languageProvider
    });

  app.use("/api/health", createHealthRouter());
  app.use("/api/users", requireAuth, createUsersRouter(options.usersRouterDeps));
  app.use("/api/videos", requireAuth, createVideosRouter(options.videosRouterDeps));
  app.use(
    "/api/transcripts",
    requireAuth,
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
    createTranslationRouter({
      languageProvider,
      dispatcher,
      ...options.translationRouterDeps
    })
  );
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
