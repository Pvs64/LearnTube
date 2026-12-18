import { createApp } from "./app";
import { parseApiEnv } from "./config/env";
import { connectToDatabase, disconnectFromDatabase } from "./db/connection";
import { logger } from "./lib/logger";
import { captureExceptionWithSentry, initSentry } from "./lib/sentry";

async function startServer(): Promise<void> {
  const env = parseApiEnv();
  initSentry(env, "api");
  await connectToDatabase(env.MONGODB_URI);

  const app = createApp({ env });
  const server = app.listen(env.PORT, () => {
    logger.info("LearnTube API server listening", {
      port: env.PORT,
      environment: env.NODE_ENV
    });
  });

  const shutdown = async (signal: string) => {
    logger.info("Shutting down API server", { signal });
    server.close(async () => {
      await disconnectFromDatabase();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

startServer().catch((err) => {
  captureExceptionWithSentry(err);
  logger.error("Failed to start LearnTube API server", {
    message: err instanceof Error ? err.message : String(err)
  });
  process.exit(1);
});
