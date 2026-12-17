import { randomUUID } from "node:crypto";
import type { OutputLanguage, ProcessingJobDto, ProcessingJobType } from "@learntube/shared";
import { Queue } from "bullmq";
import IORedis from "ioredis";
import type { ApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import { logger } from "../lib/logger";
import {
  ProcessingJobModel,
  TranscriptSourceModel,
  type ProcessingJobDocument
} from "../models";
import type { TempAudioStorage } from "./storage.service";
import { persistProcessedTranscript } from "./transcriptPipeline.service";
import {
  transcribeAudioWithChunking,
  type SpeechToTextProvider
} from "./transcription.service";
import {
  translateAndPersistTranscript,
  type LanguageModelProvider
} from "./translation.service";

export const PROCESSING_QUEUE_NAME = "learntube-processing";

export interface AudioTranscriptionJobPayload {
  jobId: string;
  ownerId: string;
  videoRef: string;
  videoId: string;
  sourceRef: string;
  tempStorageKey: string;
  mimeType: string;
  fileName: string;
  languageHint?: string;
}

export interface TranscriptTranslationJobPayload {
  jobId: string;
  ownerId: string;
  videoId: string;
  targetLanguage: OutputLanguage;
  forceRegenerate?: boolean;
}

export function mapProcessingJobToDto(job: ProcessingJobDocument): ProcessingJobDto {
  return {
    jobId: job.jobId,
    type: job.type,
    status: job.status,
    videoId: job.videoId,
    attempts: job.attempts,
    error: job.error,
    progressPercent: job.progressPercent,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString()
  };
}

/**
 * Executes an audio transcription job end-to-end:
 * downloads temp audio -> chunked speech-to-text -> saves transcript + chunks ->
 * deletes raw audio by default -> updates job status.
 */
export async function executeAudioTranscriptionJob(
  payload: AudioTranscriptionJobPayload,
  deps: {
    storage: TempAudioStorage;
    sttProvider: SpeechToTextProvider;
  }
): Promise<void> {
  await ProcessingJobModel.updateOne(
    { jobId: payload.jobId },
    {
      $set: { status: "processing", progressPercent: 5, error: undefined },
      $inc: { attempts: 1 }
    }
  );

  try {
    const audioBuffer = await deps.storage.getObject(payload.tempStorageKey);
    const result = await transcribeAudioWithChunking({
      buffer: audioBuffer,
      mimeType: payload.mimeType,
      fileName: payload.fileName,
      languageHint: payload.languageHint,
      provider: deps.sttProvider,
      onProgress: async (percent) => {
        await ProcessingJobModel.updateOne(
          { jobId: payload.jobId },
          { $set: { progressPercent: percent } }
        );
      }
    });

    await persistProcessedTranscript({
      ownerId: payload.ownerId,
      videoRef: payload.videoRef,
      sourceRef: payload.sourceRef,
      videoId: payload.videoId,
      source: "upload_audio",
      language: result.language,
      segments: result.segments,
      rawAudioDeleted: true
    });

    // Delete raw uploaded audio by default after successful transcription.
    await deps.storage.deleteObject(payload.tempStorageKey);
    await TranscriptSourceModel.updateOne(
      { _id: payload.sourceRef },
      { $set: { rawAudioDeletedAt: new Date() } }
    );

    await ProcessingJobModel.updateOne(
      { jobId: payload.jobId },
      { $set: { status: "completed", progressPercent: 100 } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Audio transcription failed";
    await ProcessingJobModel.updateOne(
      { jobId: payload.jobId },
      { $set: { status: "failed", error: message } }
    );
    throw err;
  }
}

export async function executeTranscriptTranslationJob(
  payload: TranscriptTranslationJobPayload,
  deps: { languageProvider: LanguageModelProvider }
): Promise<void> {
  await ProcessingJobModel.updateOne(
    { jobId: payload.jobId },
    {
      $set: { status: "processing", progressPercent: 5, error: undefined },
      $inc: { attempts: 1 }
    }
  );

  try {
    await translateAndPersistTranscript({
      ownerId: payload.ownerId,
      videoId: payload.videoId,
      targetLanguage: payload.targetLanguage,
      forceRegenerate: payload.forceRegenerate,
      provider: deps.languageProvider,
      onProgress: async (percent) => {
        await ProcessingJobModel.updateOne(
          { jobId: payload.jobId },
          { $set: { progressPercent: percent } }
        );
      }
    });

    await ProcessingJobModel.updateOne(
      { jobId: payload.jobId },
      { $set: { status: "completed", progressPercent: 100 } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Transcript translation failed";
    await ProcessingJobModel.updateOne(
      { jobId: payload.jobId },
      { $set: { status: "failed", error: message } }
    );
    throw err;
  }
}

export interface JobQueueDispatcher {
  enqueueAudioTranscription(payload: AudioTranscriptionJobPayload): Promise<void>;
  enqueueTranscriptTranslation(payload: TranscriptTranslationJobPayload): Promise<void>;
  close(): Promise<void>;
}

export function createJobQueueDispatcher(options: {
  env: ApiEnv;
  storage: TempAudioStorage;
  sttProvider: SpeechToTextProvider;
  languageProvider?: LanguageModelProvider;
}): JobQueueDispatcher {
  if (options.env.REDIS_URL && options.env.NODE_ENV !== "test") {
    const connection = new IORedis(options.env.REDIS_URL, { maxRetriesPerRequest: null });
    const queue = new Queue<AudioTranscriptionJobPayload | TranscriptTranslationJobPayload>(
      PROCESSING_QUEUE_NAME,
      { connection }
    );

    return {
      async enqueueAudioTranscription(payload) {
        await queue.add("audio_transcription", payload, {
          jobId: payload.jobId,
          attempts: 3,
          backoff: { type: "exponential", delay: 3000 },
          removeOnComplete: 100,
          removeOnFail: 200
        });
      },
      async enqueueTranscriptTranslation(payload) {
        await queue.add("transcript_translation", payload, {
          jobId: payload.jobId,
          attempts: 3,
          backoff: { type: "exponential", delay: 2000 },
          removeOnComplete: 100,
          removeOnFail: 200
        });
      },
      async close() {
        await queue.close();
        await connection.quit();
      }
    };
  }

  // Fallback in-process async runner when REDIS_URL is omitted in local dev.
  return {
    async enqueueAudioTranscription(payload) {
      setImmediate(() => {
        void executeAudioTranscriptionJob(payload, {
          storage: options.storage,
          sttProvider: options.sttProvider
        }).catch((err) => {
          logger.error("In-process audio transcription job failed", {
            jobId: payload.jobId,
            error: err instanceof Error ? err.message : String(err)
          });
        });
      });
    },
    async enqueueTranscriptTranslation(payload) {
      if (!options.languageProvider) {
        throw AppError.badRequest("Language model provider is not configured for translation jobs");
      }
      const languageProvider = options.languageProvider;
      setImmediate(() => {
        void executeTranscriptTranslationJob(payload, { languageProvider }).catch((err) => {
          logger.error("In-process transcript translation job failed", {
            jobId: payload.jobId,
            error: err instanceof Error ? err.message : String(err)
          });
        });
      });
    },
    async close() {}
  };
}

export async function createProcessingJobRecord(input: {
  userId: string;
  videoRef?: string;
  videoId?: string;
  type: ProcessingJobType;
  payload?: Record<string, unknown>;
}): Promise<ProcessingJobDocument> {
  return ProcessingJobModel.create({
    jobId: `job_${randomUUID()}`,
    userId: input.userId,
    videoRef: input.videoRef,
    videoId: input.videoId,
    type: input.type,
    status: "queued",
    attempts: 0,
    progressPercent: 0,
    payload: input.payload
  });
}

export async function getOwnedProcessingJob(
  userId: string,
  jobId: string
): Promise<ProcessingJobDto> {
  const job = await ProcessingJobModel.findOne({ jobId });
  if (!job) {
    throw AppError.notFound("Processing job not found");
  }
  if (String(job.userId) !== userId) {
    throw AppError.forbidden("You do not have access to this processing job");
  }
  return mapProcessingJobToDto(job);
}

export async function retryOwnedProcessingJob(
  userId: string,
  jobId: string,
  dispatcher: JobQueueDispatcher
): Promise<ProcessingJobDto> {
  const job = await ProcessingJobModel.findOne({ jobId });
  if (!job) {
    throw AppError.notFound("Processing job not found");
  }
  if (String(job.userId) !== userId) {
    throw AppError.forbidden("You do not have permission to retry this job");
  }
  if (job.status !== "failed") {
    throw AppError.badRequest("Only failed processing jobs can be retried");
  }
  if (job.type === "audio_transcription" && job.payload) {
    job.status = "queued";
    job.error = undefined;
    job.progressPercent = 0;
    await job.save();

    await dispatcher.enqueueAudioTranscription(
      job.payload as unknown as AudioTranscriptionJobPayload
    );
    return mapProcessingJobToDto(job);
  }

  if (job.type === "transcript_translation" && job.payload) {
    job.status = "queued";
    job.error = undefined;
    job.progressPercent = 0;
    await job.save();

    await dispatcher.enqueueTranscriptTranslation(
      job.payload as unknown as TranscriptTranslationJobPayload
    );
    return mapProcessingJobToDto(job);
  }

  throw AppError.badRequest("This job type cannot be retried automatically");
}
