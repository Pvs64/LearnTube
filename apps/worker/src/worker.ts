import { Worker } from "bullmq";
import dotenv from "dotenv";
import IORedis from "ioredis";
import { parseApiEnv } from "../../api/src/config/env";
import { connectToDatabase, disconnectFromDatabase } from "../../api/src/db/connection";
import { logger } from "../../api/src/lib/logger";
import { captureExceptionWithSentry, initSentry } from "../../api/src/lib/sentry";
import {
  PROCESSING_QUEUE_NAME,
  executeAudioTranscriptionJob,
  executeEmbeddingGenerationJob,
  executeFlashcardGenerationJob,
  executeQuizGenerationJob,
  executeSummaryGenerationJob,
  executeTranscriptTranslationJob,
  type AudioTranscriptionJobPayload,
  type EmbeddingGenerationJobPayload,
  type FlashcardGenerationJobPayload,
  type QuizGenerationJobPayload,
  type SummaryGenerationJobPayload,
  type TranscriptTranslationJobPayload
} from "../../api/src/services/processing.service";
import { createRagAiProvider } from "../../api/src/services/ragChat.service";
import { createRevisionAiProvider } from "../../api/src/services/revision.service";
import {
  cleanupAbandonedAudioUploads,
  createTempAudioStorage
} from "../../api/src/services/storage.service";
import { createStudyMaterialAiProvider } from "../../api/src/services/studyMaterial.service";
import { createSpeechToTextProvider } from "../../api/src/services/transcription.service";
import { createLanguageModelProvider } from "../../api/src/services/translation.service";

dotenv.config();

async function startWorker(): Promise<void> {
  // Worker only requires MongoDB + Redis + optional OpenAI/S3; provide placeholder Clerk key if unset.
  const env = parseApiEnv({
    CLERK_SECRET_KEY: process.env.CLERK_SECRET_KEY ?? "worker_unused",
    ...process.env
  });

  if (!env.REDIS_URL) {
    throw new Error("REDIS_URL is required to run the LearnTube BullMQ worker");
  }

  initSentry(env, "worker");
  await connectToDatabase(env.MONGODB_URI);

  const storage = createTempAudioStorage(env);
  const sttProvider = createSpeechToTextProvider(env);
  const languageProvider = createLanguageModelProvider(env);
  const studyProvider = createStudyMaterialAiProvider(env);
  const ragProvider = createRagAiProvider(env);
  const revisionProvider = createRevisionAiProvider(env);
  const connection = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });

  const worker = new Worker<
    | AudioTranscriptionJobPayload
    | TranscriptTranslationJobPayload
    | SummaryGenerationJobPayload
    | EmbeddingGenerationJobPayload
    | FlashcardGenerationJobPayload
    | QuizGenerationJobPayload
  >(
    PROCESSING_QUEUE_NAME,
    async (job) => {
      logger.info("Processing BullMQ job", {
        bullJobId: job.id,
        jobId: job.data.jobId,
        name: job.name,
        videoId: job.data.videoId
      });

      if (job.name === "audio_transcription") {
        await executeAudioTranscriptionJob(job.data as AudioTranscriptionJobPayload, {
          storage,
          sttProvider
        });
      } else if (job.name === "transcript_translation") {
        await executeTranscriptTranslationJob(job.data as TranscriptTranslationJobPayload, {
          languageProvider
        });
      } else if (job.name === "summary_generation") {
        await executeSummaryGenerationJob(job.data as SummaryGenerationJobPayload, {
          studyProvider
        });
      } else if (job.name === "embedding_generation") {
        await executeEmbeddingGenerationJob(job.data as EmbeddingGenerationJobPayload, {
          ragProvider
        });
      } else if (job.name === "flashcard_generation") {
        await executeFlashcardGenerationJob(job.data as FlashcardGenerationJobPayload, {
          revisionProvider
        });
      } else if (job.name === "quiz_generation") {
        await executeQuizGenerationJob(job.data as QuizGenerationJobPayload, {
          revisionProvider
        });
      }
    },
    {
      connection,
      concurrency: 3
    }
  );

  worker.on("completed", (job) => {
    logger.info("Completed BullMQ job", { jobId: job.data.jobId, videoId: job.data.videoId });
  });

  worker.on("failed", (job, err) => {
    captureExceptionWithSentry(err, { jobId: job?.data?.jobId, queue: PROCESSING_QUEUE_NAME });
    logger.error("Failed BullMQ job", {
      jobId: job?.data?.jobId,
      error: err.message
    });
  });

  // Periodically sweep abandoned temporary audio objects past retention expiry.
  const cleanupInterval = setInterval(() => {
    void cleanupAbandonedAudioUploads(storage)
      .then((count) => {
        if (count > 0) {
          logger.info("Cleaned up expired temporary audio uploads", { count });
        }
      })
      .catch((err) => {
        logger.warn("Audio retention cleanup failed", {
          error: err instanceof Error ? err.message : String(err)
        });
      });
  }, 60 * 60 * 1000);

  const shutdown = async (signal: string) => {
    logger.info("Shutting down LearnTube worker", { signal });
    clearInterval(cleanupInterval);
    await worker.close();
    await connection.quit();
    await disconnectFromDatabase();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  logger.info("LearnTube BullMQ worker started", { queue: PROCESSING_QUEUE_NAME });
}

startWorker().catch((err) => {
  logger.error("Failed to start LearnTube worker", {
    message: err instanceof Error ? err.message : String(err)
  });
  process.exit(1);
});
