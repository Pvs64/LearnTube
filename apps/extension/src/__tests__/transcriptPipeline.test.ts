import {
  buildTopicAwareChunks,
  detectTranscriptLanguageHint,
  formatSecondsToTimestamp,
  parsePlainTranscript,
  parseSrtTranscript,
  parseVttTranscript,
  reassembleChunkedAudioSegments,
  searchTranscriptSegments,
  segmentIntoParagraphs
} from "@learntube/shared";
import { describe, expect, it } from "vitest";

describe("Transcript pipeline utilities", () => {
  it("parses SRT captions into normalized timestamped segments", () => {
    const srt = `1
00:00:01,000 --> 00:00:04,500
Welcome to DBMS normalization.

2
00:00:05,000 --> 00:00:09,000
Today we cover 1NF, 2NF, and 3NF.`;

    const segments = parseSrtTranscript(srt);
    expect(segments).toHaveLength(2);
    expect(segments[0]).toEqual({
      index: 0,
      startSeconds: 1,
      endSeconds: 4.5,
      text: "Welcome to DBMS normalization."
    });
    expect(segments[1]?.startSeconds).toBe(5);
  });

  it("parses WebVTT captions and strips tags", () => {
    const vtt = `WEBVTT

00:10.000 --> 00:14.200
<v Instructor>Binary search runs in O(log n).</v>`;

    const segments = parseVttTranscript(vtt);
    expect(segments).toHaveLength(1);
    expect(segments[0]?.startSeconds).toBe(10);
    expect(segments[0]?.text).toBe("Binary search runs in O(log n).");
  });

  it("parses inline-timestamped plain text and adjusts endSeconds", () => {
    const text = `[00:00] Introduction to indexes.
[00:15] B-Trees keep lookups balanced.`;

    const segments = parsePlainTranscript(text);
    expect(segments).toHaveLength(2);
    expect(segments[0]?.endSeconds).toBe(15);
    expect(segments[1]?.startSeconds).toBe(15);
  });

  it("groups segments into paragraphs and topic-aware chunks", () => {
    const segments = [
      { index: 0, startSeconds: 0, endSeconds: 5, text: "Indexes speed up SQL lookups." },
      { index: 1, startSeconds: 12, endSeconds: 18, text: "Now let us examine B+ trees in detail." }
    ];

    const paragraphs = segmentIntoParagraphs(segments, { pauseGapSeconds: 4 });
    expect(paragraphs).toHaveLength(2);

    const chunks = buildTopicAwareChunks(paragraphs, { targetTokens: 50 });
    expect(chunks.length).toBeGreaterThanOrEqual(1);
    expect(chunks[0]?.topicHint).toContain("Indexes speed up");
  });

  it("reassembles chunked audio transcription segments with preserved offsets and detects missing chunks", () => {
    const merged = reassembleChunkedAudioSegments(
      [
        {
          chunkIndex: 1,
          offsetSeconds: 600,
          segments: [{ index: 0, startSeconds: 2, endSeconds: 6, text: "Second chunk content" }]
        },
        {
          chunkIndex: 0,
          offsetSeconds: 0,
          segments: [{ index: 0, startSeconds: 1, endSeconds: 4, text: "First chunk content" }]
        }
      ],
      2
    );

    expect(merged).toHaveLength(2);
    expect(merged[0]?.startSeconds).toBe(1);
    expect(merged[1]?.startSeconds).toBe(602);

    expect(() =>
      reassembleChunkedAudioSegments(
        [{ chunkIndex: 0, offsetSeconds: 0, segments: [] }],
        2
      )
    ).toThrow(/Missing transcribed audio chunks: 1/);
  });

  it("detects language hints, formats timestamps, and searches segments", () => {
    expect(detectTranscriptLanguageHint("Aaj hum DBMS mein 3NF samjhenge aur dekho")).toBe(
      "hinglish"
    );
    expect(detectTranscriptLanguageHint("Normalization eliminates redundant data.")).toBe("en");
    expect(formatSecondsToTimestamp(3665)).toBe("01:01:05");

    const matches = searchTranscriptSegments(
      [
        { index: 0, startSeconds: 0, endSeconds: 5, text: "First normal form removes repeating groups." },
        { index: 1, startSeconds: 5, endSeconds: 10, text: "Second normal form removes partial dependencies." }
      ],
      "partial"
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]?.segmentIndex).toBe(1);
  });
});
