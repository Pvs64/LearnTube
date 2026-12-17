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
import { createUsersRouter, type UsersRouterDeps } from "./routes/users.routes";
import { createVideosRouter, type VideosRouterDeps } from "./routes/videos.routes";
import type { syncAuthenticatedUser } from "./services/user.service";

export interface CreateAppOptions {
  env: ApiEnv;
  verifyBearerToken?: TokenVerifier;
  syncUser?: typeof syncAuthenticatedUser;
  usersRouterDeps?: UsersRouterDeps;
  videosRouterDeps?: VideosRouterDeps;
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
  app.use(express.json({ limit: "1mb" }));
  app.use(requestLogger);

  const requireAuth = createRequireAuthMiddleware({
    verifyBearerToken: options.verifyBearerToken ?? createClerkTokenVerifier(options.env),
    syncUser: options.syncUser
  });

  app.use("/api/health", createHealthRouter());
  app.use("/api/users", requireAuth, createUsersRouter(options.usersRouterDeps));
  app.use("/api/videos", requireAuth, createVideosRouter(options.videosRouterDeps));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
