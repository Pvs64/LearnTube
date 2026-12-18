import { randomUUID } from "node:crypto";
import type {
  OutputLanguage,
  ProcessingJobDto,
  ProcessingJobType,
  QuizDifficultyFilter,
  SummaryDepth
} from "@learntube/shared";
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
import {
  generateAndPersistSummary,
  type StudyMaterialAiProvider
} from "./studyMaterial.service";
import {
  generateAndPersistFlashcards,
  generateAndPersistQuiz,
  type RevisionAiProvider
} from "./revision.service";
import {
  generateEmbeddingsForTranscript,
  type RagAiProvider
} from "./ragChat.service";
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

export interface SummaryGenerationJobPayload {
  jobId: string;
  ownerId: string;
  videoId: string;
  depth: SummaryDepth;
  language: OutputLanguage;
  forceRegenerate?: boolean;
}

export interface EmbeddingGenerationJobPayload {
  jobId: string;
  ownerId: string;
  videoId: string;
  forceRegenerate?: boolean;
}

export interface FlashcardGenerationJobPayload {
  jobId: string;
  ownerId: string;
  videoId: string;
  language: OutputLanguage;
  count: number;
  difficulty: QuizDifficultyFilter;
  forceRegenerate?: boolean;
}

export interface QuizGenerationJobPayload {
  jobId: string;
  ownerId: string;
  videoId: string;
  language: OutputLanguage;
  questionCount: number;
  difficulty: QuizDifficultyFilter;
  topicFilter?: string;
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

export async function executeSummaryGenerationJob(
  payload: SummaryGenerationJobPayload,
  deps: { studyProvider: StudyMaterialAiProvider }
): Promise<void> {
  await ProcessingJobModel.updateOne(
    { jobId: payload.jobId },
    {
      $set: { status: "processing", progressPercent: 5, error: undefined },
      $inc: { attempts: 1 }
    }
  );

  try {
    await generateAndPersistSummary({
      ownerId: payload.ownerId,
      input: {
        videoId: payload.videoId,
        depth: payload.depth,
        language: payload.language,
        forceRegenerate: payload.forceRegenerate ?? false
      },
      provider: deps.studyProvider,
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
    const message = err instanceof Error ? err.message : "Summary generation failed";
    await ProcessingJobModel.updateOne(
      { jobId: payload.jobId },
      { $set: { status: "failed", error: message } }
    );
    throw err;
  }
}

export async function executeEmbeddingGenerationJob(
  payload: EmbeddingGenerationJobPayload,
  deps: { ragProvider: RagAiProvider }
): Promise<void> {
  await ProcessingJobModel.updateOne(
    { jobId: payload.jobId },
    {
      $set: { status: "processing", progressPercent: 5, error: undefined },
      $inc: { attempts: 1 }
    }
  );

  try {
    await generateEmbeddingsForTranscript({
      ownerId: payload.ownerId,
      videoId: payload.videoId,
      forceRegenerate: payload.forceRegenerate,
      provider: deps.ragProvider,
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
    const message = err instanceof Error ? err.message : "Embedding generation failed";
    await ProcessingJobModel.updateOne(
      { jobId: payload.jobId },
      { $set: { status: "failed", error: message } }
    );
    throw err;
  }
}

export async function executeFlashcardGenerationJob(
  payload: FlashcardGenerationJobPayload,
  deps: { revisionProvider: RevisionAiProvider }
): Promise<void> {
  await ProcessingJobModel.updateOne(
    { jobId: payload.jobId },
    {
      $set: { status: "processing", progressPercent: 10, error: undefined },
      $inc: { attempts: 1 }
    }
  );

  try {
    await generateAndPersistFlashcards({
      ownerId: payload.ownerId,
      input: {
        videoId: payload.videoId,
        language: payload.language,
        count: payload.count,
        difficulty: payload.difficulty,
        forceRegenerate: payload.forceRegenerate ?? false
      },
      provider: deps.revisionProvider
    });

    await ProcessingJobModel.updateOne(
      { jobId: payload.jobId },
      { $set: { status: "completed", progressPercent: 100 } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Flashcard generation failed";
    await ProcessingJobModel.updateOne(
      { jobId: payload.jobId },
      { $set: { status: "failed", error: message } }
    );
    throw err;
  }
}

export async function executeQuizGenerationJob(
  payload: QuizGenerationJobPayload,
  deps: { revisionProvider: RevisionAiProvider }
): Promise<void> {
  await ProcessingJobModel.updateOne(
    { jobId: payload.jobId },
    {
      $set: { status: "processing", progressPercent: 10, error: undefined },
      $inc: { attempts: 1 }
    }
  );

  try {
    await generateAndPersistQuiz({
      ownerId: payload.ownerId,
      input: {
        videoId: payload.videoId,
        language: payload.language,
        questionCount: payload.questionCount,
        difficulty: payload.difficulty,
        topicFilter: payload.topicFilter,
        forceRegenerate: payload.forceRegenerate ?? false
      },
      provider: deps.revisionProvider
    });

    await ProcessingJobModel.updateOne(
      { jobId: payload.jobId },
      { $set: { status: "completed", progressPercent: 100 } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Quiz generation failed";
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
  enqueueSummaryGeneration(payload: SummaryGenerationJobPayload): Promise<void>;
  enqueueEmbeddingGeneration(payload: EmbeddingGenerationJobPayload): Promise<void>;
  enqueueFlashcardGeneration(payload: FlashcardGenerationJobPayload): Promise<void>;
  enqueueQuizGeneration(payload: QuizGenerationJobPayload): Promise<void>;
  close(): Promise<void>;
}

export function createJobQueueDispatcher(options: {
  env: ApiEnv;
  storage: TempAudioStorage;
  sttProvider: SpeechToTextProvider;
  languageProvider?: LanguageModelProvider;
  studyProvider?: StudyMaterialAiProvider;
  ragProvider?: RagAiProvider;
  revisionProvider?: RevisionAiProvider;
}): JobQueueDispatcher {
  if (options.env.REDIS_URL && options.env.NODE_ENV !== "test") {
    const connection = new IORedis(options.env.REDIS_URL, { maxRetriesPerRequest: null });
    const queue = new Queue<
      | AudioTranscriptionJobPayload
      | TranscriptTranslationJobPayload
      | SummaryGenerationJobPayload
      | EmbeddingGenerationJobPayload
      | FlashcardGenerationJobPayload
      | QuizGenerationJobPayload
    >(PROCESSING_QUEUE_NAME, { connection });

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
      async enqueueSummaryGeneration(payload) {
        await queue.add("summary_generation", payload, {
          jobId: payload.jobId,
          attempts: 3,
          backoff: { type: "exponential", delay: 2000 },
          removeOnComplete: 100,
          removeOnFail: 200
        });
      },
      async enqueueEmbeddingGeneration(payload) {
        await queue.add("embedding_generation", payload, {
          jobId: payload.jobId,
          attempts: 3,
          backoff: { type: "exponential", delay: 2000 },
          removeOnComplete: 100,
          removeOnFail: 200
        });
      },
      async enqueueFlashcardGeneration(payload) {
        await queue.add("flashcard_generation", payload, {
          jobId: payload.jobId,
          attempts: 3,
          backoff: { type: "exponential", delay: 2000 },
          removeOnComplete: 100,
          removeOnFail: 200
        });
      },
      async enqueueQuizGeneration(payload) {
        await queue.add("quiz_generation", payload, {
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
    async enqueueSummaryGeneration(payload) {
      if (!options.studyProvider) {
        throw AppError.badRequest("Study AI provider is not configured for summary jobs");
      }
      const studyProvider = options.studyProvider;
      setImmediate(() => {
        void executeSummaryGenerationJob(payload, { studyProvider }).catch((err) => {
          logger.error("In-process summary generation job failed", {
            jobId: payload.jobId,
            error: err instanceof Error ? err.message : String(err)
          });
        });
      });
    },
    async enqueueEmbeddingGeneration(payload) {
      if (!options.ragProvider) {
        throw AppError.badRequest("RAG AI provider is not configured for embedding jobs");
      }
      const ragProvider = options.ragProvider;
      setImmediate(() => {
        void executeEmbeddingGenerationJob(payload, { ragProvider }).catch((err) => {
          logger.error("In-process embedding generation job failed", {
            jobId: payload.jobId,
            error: err instanceof Error ? err.message : String(err)
          });
        });
      });
    },
    async enqueueFlashcardGeneration(payload) {
      if (!options.revisionProvider) {
        throw AppError.badRequest("Revision AI provider is not configured for flashcard jobs");
      }
      const revisionProvider = options.revisionProvider;
      setImmediate(() => {
        void executeFlashcardGenerationJob(payload, { revisionProvider }).catch((err) => {
          logger.error("In-process flashcard generation job failed", {
            jobId: payload.jobId,
            error: err instanceof Error ? err.message : String(err)
          });
        });
      });
    },
    async enqueueQuizGeneration(payload) {
      if (!options.revisionProvider) {
        throw AppError.badRequest("Revision AI provider is not configured for quiz jobs");
      }
      const revisionProvider = options.revisionProvider;
      setImmediate(() => {
        void executeQuizGenerationJob(payload, { revisionProvider }).catch((err) => {
          logger.error("In-process quiz generation job failed", {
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

  if (job.type === "summary_generation" && job.payload) {
    job.status = "queued";
    job.error = undefined;
    job.progressPercent = 0;
    await job.save();

    await dispatcher.enqueueSummaryGeneration(
      job.payload as unknown as SummaryGenerationJobPayload
    );
    return mapProcessingJobToDto(job);
  }

  if (job.type === "embedding_generation" && job.payload) {
    job.status = "queued";
    job.error = undefined;
    job.progressPercent = 0;
    await job.save();

    await dispatcher.enqueueEmbeddingGeneration(
      job.payload as unknown as EmbeddingGenerationJobPayload
    );
    return mapProcessingJobToDto(job);
  }

  if (job.type === "flashcard_generation" && job.payload) {
    job.status = "queued";
    job.error = undefined;
    job.progressPercent = 0;
    await job.save();

    await dispatcher.enqueueFlashcardGeneration(
      job.payload as unknown as FlashcardGenerationJobPayload
    );
    return mapProcessingJobToDto(job);
  }

  if (job.type === "quiz_generation" && job.payload) {
    job.status = "queued";
    job.error = undefined;
    job.progressPercent = 0;
    await job.save();

    await dispatcher.enqueueQuizGeneration(job.payload as unknown as QuizGenerationJobPayload);
    return mapProcessingJobToDto(job);
  }

  throw AppError.badRequest("This job type cannot be retried automatically");
}
