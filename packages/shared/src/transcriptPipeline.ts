import type {
  TranscriptParagraph,
  TranscriptSearchMatch,
  TranscriptSegment,
  TranscriptTextFormat
} from "./transcript";

/**
 * Formats seconds into `MM:SS` or `HH:MM:SS`.
 */
export function formatSecondsToTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

/**
 * Parses timestamps like `01:23`, `01:23.450`, `01:23:45,678`, or `01:23:45.678` into seconds.
 */
export function parseTimestampToSeconds(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".");
  const parts = cleaned.split(":");
  if (parts.length < 2 || parts.length > 3) {
    return null;
  }

  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => Number.isNaN(n) || n < 0)) {
    return null;
  }

  if (nums.length === 2) {
    const [m = 0, s = 0] = nums;
    return Math.round((m * 60 + s) * 1000) / 1000;
  }

  const [h = 0, m = 0, s = 0] = nums;
  return Math.round((h * 3600 + m * 60 + s) * 1000) / 1000;
}

function cleanCaptionLine(line: string): string {
  return line
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parses SubRip (.srt) caption content into canonical TranscriptSegment[].
 */
export function parseSrtTranscript(content: string): TranscriptSegment[] {
  const blocks = content.replace(/\r\n/g, "\n").trim().split(/\n\s*\n/);
  const segments: TranscriptSegment[] = [];

  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    const timingLineIdx = lines.findIndex((line) => line.includes("-->"));
    if (timingLineIdx === -1) continue;

    const timingLine = lines[timingLineIdx];
    if (!timingLine) continue;

    const [rawStart, rawEnd] = timingLine.split("-->").map((part) => part.trim().split(" ")[0] ?? "");
    const startSeconds = parseTimestampToSeconds(rawStart ?? "");
    const endSeconds = parseTimestampToSeconds(rawEnd ?? "");
    if (startSeconds === null || endSeconds === null) continue;

    const text = cleanCaptionLine(lines.slice(timingLineIdx + 1).join(" "));
    if (!text) continue;

    segments.push({
      index: segments.length,
      startSeconds,
      endSeconds: Math.max(startSeconds, endSeconds),
      text
    });
  }

  return segments;
}

/**
 * Parses WebVTT (.vtt) caption content into canonical TranscriptSegment[].
 */
export function parseVttTranscript(content: string): TranscriptSegment[] {
  const normalized = content
    .replace(/\r\n/g, "\n")
    .replace(/^\uFEFF?WEBVTT[^\n]*\n*/i, "");
  return parseSrtTranscript(normalized);
}

const INLINE_TIMESTAMP_LINE = /^[\[(]?((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)[\])]?\s*[-–:]?\s+(.+)$/;

/**
 * Parses plain text transcripts (with optional `[MM:SS]` inline timestamps) into segments.
 */
export function parsePlainTranscript(content: string): TranscriptSegment[] {
  const lines = content
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const segments: TranscriptSegment[] = [];
  let hasInlineTimestamps = false;

  for (const line of lines) {
    const match = INLINE_TIMESTAMP_LINE.exec(line);
    if (match && match[1] && match[2]) {
      const startSeconds = parseTimestampToSeconds(match[1]);
      if (startSeconds !== null) {
        hasInlineTimestamps = true;
        segments.push({
          index: segments.length,
          startSeconds,
          endSeconds: startSeconds + 5,
          text: cleanCaptionLine(match[2])
        });
        continue;
      }
    }

    if (hasInlineTimestamps && segments.length > 0) {
      const last = segments[segments.length - 1];
      if (last) {
        last.text = `${last.text} ${cleanCaptionLine(line)}`.trim();
      }
    } else {
      const sentences = line
        .split(/(?<=[.!?])\s+/)
        .map((s) => cleanCaptionLine(s))
        .filter(Boolean);

      for (const sentence of sentences) {
        const startSeconds = segments.length * 6;
        segments.push({
          index: segments.length,
          startSeconds,
          endSeconds: startSeconds + 6,
          text: sentence
        });
      }
    }
  }

  // Adjust endSeconds of inline-timestamped lines to touch the next line's start.
  if (hasInlineTimestamps) {
    for (let i = 0; i < segments.length - 1; i++) {
      const curr = segments[i];
      const next = segments[i + 1];
      if (curr && next && next.startSeconds > curr.startSeconds) {
        curr.endSeconds = next.startSeconds;
      }
    }
  }

  return segments;
}

/**
 * Dispatches transcript parsing by format (`plain`, `srt`, or `vtt`).
 */
export function parseTranscriptByFormat(
  content: string,
  format: TranscriptTextFormat
): TranscriptSegment[] {
  switch (format) {
    case "srt":
      return parseSrtTranscript(content);
    case "vtt":
      return parseVttTranscript(content);
    default:
      return parsePlainTranscript(content);
  }
}

/**
 * Groups fine-grained transcript segments into readable paragraphs based on
 * pause gaps and target word count.
 */
export function segmentIntoParagraphs(
  segments: readonly TranscriptSegment[],
  options: { maxWordsPerParagraph?: number; pauseGapSeconds?: number } = {}
): TranscriptParagraph[] {
  const maxWords = options.maxWordsPerParagraph ?? 85;
  const pauseGap = options.pauseGapSeconds ?? 3.5;

  const paragraphs: TranscriptParagraph[] = [];
  let bucket: TranscriptSegment[] = [];
  let wordCount = 0;

  const flush = () => {
    if (bucket.length === 0) return;
    const first = bucket[0];
    const last = bucket[bucket.length - 1];
    if (!first || !last) return;

    paragraphs.push({
      index: paragraphs.length,
      startSeconds: first.startSeconds,
      endSeconds: last.endSeconds,
      text: bucket.map((s) => s.text).join(" ").replace(/\s+/g, " ").trim(),
      segmentIndices: bucket.map((s) => s.index)
    });
    bucket = [];
    wordCount = 0;
  };

  for (const seg of segments) {
    const prev = bucket[bucket.length - 1];
    const segWords = seg.text.split(/\s+/).filter(Boolean).length;
    const gap = prev ? seg.startSeconds - prev.endSeconds : 0;
    const endsSentence = prev ? /[.!?]$/.test(prev.text) : false;

    if (
      bucket.length > 0 &&
      (gap >= pauseGap || (wordCount + segWords > maxWords && endsSentence) || wordCount >= maxWords * 1.3)
    ) {
      flush();
    }

    bucket.push(seg);
    wordCount += segWords;
  }

  flush();
  return paragraphs;
}

export interface TopicChunkDraft {
  chunkIndex: number;
  startSeconds: number;
  endSeconds: number;
  text: string;
  topicHint?: string;
  tokenEstimate: number;
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.split(/\s+/).filter(Boolean).length * 1.35));
}

function extractTopicHint(text: string): string | undefined {
  const firstSentence = text.split(/[.!?]/)[0]?.trim() ?? "";
  const words = firstSentence.split(/\s+/).filter(Boolean).slice(0, 7);
  return words.length >= 2 ? words.join(" ") : undefined;
}

/**
 * Builds topic-aware chunks from segmented paragraphs for downstream summaries and RAG.
 */
export function buildTopicAwareChunks(
  paragraphs: readonly TranscriptParagraph[],
  options: { targetTokens?: number } = {}
): TopicChunkDraft[] {
  const targetTokens = options.targetTokens ?? 260;
  const chunks: TopicChunkDraft[] = [];

  let currentParas: TranscriptParagraph[] = [];
  let currentTokens = 0;

  const flush = () => {
    if (currentParas.length === 0) return;
    const first = currentParas[0];
    const last = currentParas[currentParas.length - 1];
    if (!first || !last) return;

    const text = currentParas.map((p) => p.text).join("\n\n");
    chunks.push({
      chunkIndex: chunks.length,
      startSeconds: first.startSeconds,
      endSeconds: last.endSeconds,
      text,
      topicHint: extractTopicHint(first.text),
      tokenEstimate: estimateTokens(text)
    });
    currentParas = [];
    currentTokens = 0;
  };

  for (const para of paragraphs) {
    const paraTokens = estimateTokens(para.text);
    if (currentParas.length > 0 && currentTokens + paraTokens > targetTokens) {
      flush();
    }
    currentParas.push(para);
    currentTokens += paraTokens;
  }

  flush();
  return chunks;
}

export interface AudioChunkTranscriptionResult {
  chunkIndex: number;
  offsetSeconds: number;
  segments: TranscriptSegment[];
}

/**
 * Reassembles segments produced from independently processed long-audio chunks,
 * preserving timestamps and validating no chunk index is missing.
 */
export function reassembleChunkedAudioSegments(
  chunks: readonly AudioChunkTranscriptionResult[],
  expectedTotalChunks: number
): TranscriptSegment[] {
  if (expectedTotalChunks <= 0) {
    throw new Error("expectedTotalChunks must be positive");
  }

  const byIndex = new Map<number, AudioChunkTranscriptionResult>();
  for (const chunk of chunks) {
    byIndex.set(chunk.chunkIndex, chunk);
  }

  const missing: number[] = [];
  for (let i = 0; i < expectedTotalChunks; i++) {
    if (!byIndex.has(i)) {
      missing.push(i);
    }
  }
  if (missing.length > 0) {
    throw new Error(`Missing transcribed audio chunks: ${missing.join(", ")}`);
  }

  const merged: TranscriptSegment[] = [];
  for (let i = 0; i < expectedTotalChunks; i++) {
    const chunk = byIndex.get(i);
    if (!chunk) continue;

    for (const seg of chunk.segments) {
      const startSeconds = Math.round((seg.startSeconds + chunk.offsetSeconds) * 1000) / 1000;
      const endSeconds = Math.round((seg.endSeconds + chunk.offsetSeconds) * 1000) / 1000;
      const prev = merged[merged.length - 1];

      // Skip near-duplicate boundary overlap sentences.
      if (
        prev &&
        Math.abs(prev.startSeconds - startSeconds) < 1.0 &&
        prev.text.toLowerCase() === seg.text.trim().toLowerCase()
      ) {
        continue;
      }

      merged.push({
        index: merged.length,
        startSeconds,
        endSeconds: Math.max(startSeconds, endSeconds),
        text: seg.text.trim(),
        ...(seg.speaker ? { speaker: seg.speaker } : {})
      });
    }
  }

  return merged;
}

const DEVANAGARI_REGEX = /[\u0900-\u097F]/;
const HINGLISH_MARKERS = /\b(hai|hain|kya|kaise|aur|mein|nahi|samajh|dekho|matlab|isliye|toh|yeh|woh)\b/i;

/**
 * Identifies likely source language from transcript text (`hi`, `hinglish`, or `en`).
 */
export function detectTranscriptLanguageHint(text: string): string {
  if (!text.trim()) return "unknown";
  if (DEVANAGARI_REGEX.test(text)) return "hi";
  if (HINGLISH_MARKERS.test(text)) return "hinglish";
  return "en";
}

/**
 * Searches transcript segments for case-insensitive keyword matches.
 */
export function searchTranscriptSegments(
  segments: readonly TranscriptSegment[],
  query: string
): TranscriptSearchMatch[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];

  const matches: TranscriptSearchMatch[] = [];
  for (const seg of segments) {
    if (seg.text.toLowerCase().includes(normalized)) {
      matches.push({
        segmentIndex: seg.index,
        startSeconds: seg.startSeconds,
        endSeconds: seg.endSeconds,
        text: seg.text
      });
    }
  }
  return matches;
}
