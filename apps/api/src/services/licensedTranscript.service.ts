import {
  cleanYouTubeTitle,
  detectTranscriptLanguageHint,
  parsePlainTranscript,
  parseSrtTranscript,
  parseVttTranscript,
  type TranscriptSegment
} from "@learntube/shared";
import type { ApiEnv } from "../config/env";
import { AppError } from "../lib/errors";

export interface LicensedTranscriptResult {
  providerName: string;
  language: string;
  originalText: string;
  segments: TranscriptSegment[];
  videoTitle?: string;
}

export interface LicensedTranscriptProvider {
  fetchTranscript(input: {
    videoId: string;
    url: string;
    preferredLanguage?: string;
  }): Promise<LicensedTranscriptResult>;
}

interface ProviderSegmentPayload {
  start?: number;
  offset?: number;
  end?: number;
  duration?: number;
  text?: string;
  speaker?: string;
}

interface ProviderApiResponse {
  provider?: string;
  language?: string;
  title?: string;
  format?: "plain" | "srt" | "vtt";
  text?: string;
  content?: string;
  segments?: ProviderSegmentPayload[];
}

export function normalizeProviderPayload(
  payload: ProviderApiResponse,
  fallbackProviderName = "licensed-provider"
): LicensedTranscriptResult {
  const rawSegments = Array.isArray(payload.segments) ? payload.segments : [];
  let segments: TranscriptSegment[] = [];

  if (rawSegments.length > 0) {
    segments = rawSegments
      .filter((s) => typeof s.text === "string" && s.text.trim().length > 0)
      .map((s, idx) => {
        const startSeconds = Number(s.start ?? s.offset ?? idx * 5);
        const endSeconds =
          s.end !== undefined
            ? Number(s.end)
            : s.duration !== undefined
              ? startSeconds + Number(s.duration)
              : startSeconds + 5;
        return {
          index: idx,
          startSeconds: Math.max(0, startSeconds),
          endSeconds: Math.max(startSeconds, endSeconds),
          text: String(s.text).trim(),
          ...(s.speaker ? { speaker: s.speaker } : {})
        };
      });
  } else if (typeof payload.content === "string" || typeof payload.text === "string") {
    const rawText = (payload.content ?? payload.text ?? "").trim();
    if (payload.format === "srt") {
      segments = parseSrtTranscript(rawText);
    } else if (payload.format === "vtt") {
      segments = parseVttTranscript(rawText);
    } else {
      segments = parsePlainTranscript(rawText);
    }
  }

  if (segments.length === 0) {
    throw AppError.notFound("Licensed provider returned no transcript content for this video");
  }

  const originalText = segments.map((s) => s.text).join(" ");
  const language = payload.language ?? detectTranscriptLanguageHint(originalText);

  return {
    providerName: payload.provider ?? fallbackProviderName,
    language,
    originalText,
    segments,
    ...(payload.title ? { videoTitle: cleanYouTubeTitle(payload.title) } : {})
  };
}

export class HttpLicensedTranscriptProvider implements LicensedTranscriptProvider {
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(baseUrl: string, apiKey: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.apiKey = apiKey;
  }

  async fetchTranscript(input: {
    videoId: string;
    url: string;
    preferredLanguage?: string;
  }): Promise<LicensedTranscriptResult> {
    const endpoint = new URL(this.baseUrl);
    endpoint.searchParams.set("videoId", input.videoId);
    endpoint.searchParams.set("url", input.url);
    if (input.preferredLanguage) {
      endpoint.searchParams.set("lang", input.preferredLanguage);
    }

    const response = await fetch(endpoint.toString(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "x-api-key": this.apiKey,
        Accept: "application/json"
      }
    });

    if (response.status === 404) {
      throw AppError.notFound("Transcript is not available from the licensed provider for this video");
    }
    if (!response.ok) {
      throw new AppError(
        502,
        "PROVIDER_ERROR",
        `Licensed transcript provider failed with status ${response.status}`
      );
    }

    const payload = (await response.json()) as ProviderApiResponse;
    return normalizeProviderPayload(payload);
  }
}

export function createLicensedTranscriptProvider(env: ApiEnv): LicensedTranscriptProvider {
  if (!env.LICENSED_TRANSCRIPT_PROVIDER_URL || !env.LICENSED_TRANSCRIPT_PROVIDER_API_KEY) {
    return {
      async fetchTranscript() {
        throw new AppError(
          503,
          "PROVIDER_NOT_CONFIGURED",
          "Licensed transcript provider is not configured on this server. Set LICENSED_TRANSCRIPT_PROVIDER_URL and LICENSED_TRANSCRIPT_PROVIDER_API_KEY, or upload an authorized transcript/audio file."
        );
      }
    };
  }

  return new HttpLicensedTranscriptProvider(
    env.LICENSED_TRANSCRIPT_PROVIDER_URL,
    env.LICENSED_TRANSCRIPT_PROVIDER_API_KEY
  );
}
