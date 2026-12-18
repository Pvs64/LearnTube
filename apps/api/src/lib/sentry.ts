import * as Sentry from "@sentry/node";
import type { ApiEnv } from "../config/env";
import { logger } from "./logger";

let sentryInitialized = false;

export function initSentry(env: ApiEnv, serviceName: "api" | "worker"): void {
  if (sentryInitialized || !env.SENTRY_DSN || env.NODE_ENV === "test") {
    return;
  }

  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV,
    tracesSampleRate: env.NODE_ENV === "production" ? 0.1 : 1.0,
    initialScope: {
      tags: { service: serviceName }
    }
  });
  sentryInitialized = true;
  logger.info("Sentry monitoring initialized", { service: serviceName });
}

export function captureExceptionWithSentry(
  error: unknown,
  context?: Record<string, unknown>
): void {
  if (!sentryInitialized) {
    return;
  }
  Sentry.withScope((scope) => {
    if (context) {
      scope.setExtras(context);
    }
    Sentry.captureException(error);
  });
}
