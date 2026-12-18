import {
  AUDIO_CHUNK_MAX_BYTES,
  detectTranscriptLanguageHint,
  parsePlainTranscript,
  reassembleChunkedAudioSegments,
  type AudioChunkTranscriptionResult,
  type TranscriptSegment
} from "@learntube/shared";
import OpenAI, { toFile } from "openai";
import type { ApiEnv } from "../config/env";
import { AppError } from "../lib/errors";

export interface SpeechChunkResult {
  language?: string;
  durationSeconds?: number;
  segments: TranscriptSegment[];
}

export interface SpeechToTextProvider {
  transcribeChunk(input: {
    buffer: Buffer;
    mimeType: string;
    fileName: string;
    languageHint?: string;
  }): Promise<SpeechChunkResult>;
}

interface WhisperVerboseSegment {
  start: number;
  end: number;
  text: string;
}

export class OpenAIWhisperProvider implements SpeechToTextProvider {
  private readonly client: OpenAI;

  constructor(apiKey: string) {
    this.client = new OpenAI({ apiKey });
  }

  async transcribeChunk(input: {
    buffer: Buffer;
    mimeType: string;
    fileName: string;
    languageHint?: string;
  }): Promise<SpeechChunkResult> {
    const file = await toFile(input.buffer, input.fileName, { type: input.mimeType });
    const response = await this.client.audio.transcriptions.create({
      file,
      model: "whisper-1",
      response_format: "verbose_json",
      ...(input.languageHint ? { language: input.languageHint } : {})
    });

    const verbose = response as unknown as {
      text?: string;
      language?: string;
      duration?: number;
      segments?: WhisperVerboseSegment[];
    };

    const segments: TranscriptSegment[] =
      Array.isArray(verbose.segments) && verbose.segments.length > 0
        ? verbose.segments
            .filter((s) => s.text.trim().length > 0)
            .map((s, idx) => ({
              index: idx,
              startSeconds: Math.max(0, s.start),
              endSeconds: Math.max(s.start, s.end),
              text: s.text.trim()
            }))
        : parsePlainTranscript(verbose.text ?? "");

    return {
      language: verbose.language,
      durationSeconds: verbose.duration,
      segments
    };
  }
}

export function createSpeechToTextProvider(env: ApiEnv): SpeechToTextProvider {
  if (!env.OPENAI_API_KEY) {
    return {
      async transcribeChunk() {
        throw new AppError(
          503,
          "STT_NOT_CONFIGURED",
          "OPENAI_API_KEY is required for speech-to-text audio transcription"
        );
      }
    };
  }

  return new OpenAIWhisperProvider(env.OPENAI_API_KEY);
}

/**
 * Validates raw uploaded audio buffer magic bytes against known audio/container signatures
 * (MP3/ID3, WAV/RIFF, OGG, MP4/M4A ftyp, WebM/EBML) to block disguised executables/text.
 */
export function validateAudioMagicBytes(buffer: Buffer): boolean {
  if (buffer.length < 12) return false;

  // ID3 tag (MP3) or MPEG frame sync (0xFF 0xFB / 0xFF 0xF3 / 0xFF 0xF2)
  if (
    (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) ||
    (buffer[0] === 0xff && ((buffer[1] ?? 0) & 0xe0) === 0xe0)
  ) {
    return true;
  }
  // RIFF....WAVE
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x41 &&
    buffer[10] === 0x56 &&
    buffer[11] === 0x45
  ) {
    return true;
  }
  // OggS
  if (buffer[0] === 0x4f && buffer[1] === 0x67 && buffer[2] === 0x67 && buffer[3] === 0x53) {
    return true;
  }
  // ISO BMFF / MP4 / M4A ("ftyp" at offset 4)
  if (buffer[4] === 0x66 && buffer[5] === 0x74 && buffer[6] === 0x79 && buffer[7] === 0x70) {
    return true;
  }
  // EBML / WebM / Matroska (0x1A 0x45 0xDF 0xA3)
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return true;
  }

  return false;
}

/**
 * Splits a large raw audio buffer into sequential byte slices bounded by `maxChunkBytes`.
 */
export function splitAudioBufferIntoChunks(
  buffer: Buffer,
  maxChunkBytes = AUDIO_CHUNK_MAX_BYTES
): Buffer[] {
  if (buffer.length === 0) {
    throw AppError.badRequest("Uploaded audio file is empty");
  }
  if (buffer.length <= maxChunkBytes) {
    return [buffer];
  }

  const chunks: Buffer[] = [];
  for (let offset = 0; offset < buffer.length; offset += maxChunkBytes) {
    chunks.push(buffer.subarray(offset, Math.min(offset + maxChunkBytes, buffer.length)));
  }
  return chunks;
}

/**
 * Transcribes an audio buffer, splitting large files into chunks, preserving
 * running timestamps across chunks, and reassembling into canonical segments.
 */
export async function transcribeAudioWithChunking(options: {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  languageHint?: string;
  maxChunkBytes?: number;
  provider: SpeechToTextProvider;
  onProgress?: (percent: number) => Promise<void> | void;
}): Promise<{ language: string; segments: TranscriptSegment[]; originalText: string }> {
  const rawChunks = splitAudioBufferIntoChunks(options.buffer, options.maxChunkBytes);
  const chunkResults: AudioChunkTranscriptionResult[] = [];
  let cumulativeOffsetSeconds = 0;
  let detectedLanguage: string | undefined;

  for (let i = 0; i < rawChunks.length; i++) {
    const chunkBuffer = rawChunks[i];
    if (!chunkBuffer) continue;

    const result = await options.provider.transcribeChunk({
      buffer: chunkBuffer,
      mimeType: options.mimeType,
      fileName: `chunk-${i}-${options.fileName}`,
      languageHint: options.languageHint
    });

    if (!detectedLanguage && result.language) {
      detectedLanguage = result.language;
    }

    chunkResults.push({
      chunkIndex: i,
      offsetSeconds: cumulativeOffsetSeconds,
      segments: result.segments
    });

    const lastSegEnd = result.segments[result.segments.length - 1]?.endSeconds ?? 0;
    const chunkDuration = Math.max(result.durationSeconds ?? 0, lastSegEnd);
    cumulativeOffsetSeconds += chunkDuration;

    if (options.onProgress) {
      const percent = Math.round(((i + 1) / rawChunks.length) * 85);
      await options.onProgress(percent);
    }
  }

  const segments = reassembleChunkedAudioSegments(chunkResults, rawChunks.length);
  const originalText = segments.map((s) => s.text).join(" ");
  const language = detectedLanguage ?? detectTranscriptLanguageHint(originalText);

  return {
    language,
    segments,
    originalText
  };
}
