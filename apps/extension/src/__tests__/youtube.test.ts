import {
  cleanYouTubeTitle,
  isValidYouTubeVideoId,
  parseYouTubeVideoUrl
} from "@learntube/shared";
import { describe, expect, it } from "vitest";

describe("YouTube URL and title helpers", () => {
  it("parses standard YouTube watch URLs", () => {
    const result = parseYouTubeVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s");
    expect(result).toEqual({
      videoId: "dQw4w9WgXcQ",
      canonicalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      thumbnailUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
      isShorts: false
    });
  });

  it("parses YouTube Shorts URLs", () => {
    const result = parseYouTubeVideoUrl("https://www.youtube.com/shorts/abc123XYZ_9");
    expect(result).toEqual({
      videoId: "abc123XYZ_9",
      canonicalUrl: "https://www.youtube.com/watch?v=abc123XYZ_9",
      thumbnailUrl: "https://i.ytimg.com/vi/abc123XYZ_9/hqdefault.jpg",
      isShorts: true
    });
  });

  it("parses mobile, live, and short youtu.be URLs", () => {
    expect(parseYouTubeVideoUrl("https://m.youtube.com/watch?v=a1B2c3D4e5F")?.videoId).toBe(
      "a1B2c3D4e5F"
    );
    expect(parseYouTubeVideoUrl("https://www.youtube.com/live/a1B2c3D4e5F")?.videoId).toBe(
      "a1B2c3D4e5F"
    );
    expect(parseYouTubeVideoUrl("https://youtu.be/a1B2c3D4e5F?si=test")?.videoId).toBe(
      "a1B2c3D4e5F"
    );
  });

  it("returns null for non-video YouTube pages or invalid URLs", () => {
    expect(parseYouTubeVideoUrl("https://www.youtube.com/")).toBeNull();
    expect(parseYouTubeVideoUrl("https://www.youtube.com/results?search_query=dbms")).toBeNull();
    expect(parseYouTubeVideoUrl("https://example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(parseYouTubeVideoUrl("not-a-url")).toBeNull();
  });

  it("validates 11-character video IDs", () => {
    expect(isValidYouTubeVideoId("dQw4w9WgXcQ")).toBe(true);
    expect(isValidYouTubeVideoId("short")).toBe(false);
    expect(isValidYouTubeVideoId(null)).toBe(false);
  });

  it("strips trailing YouTube suffix from document titles", () => {
    expect(cleanYouTubeTitle("DBMS Normalization 1NF 2NF 3NF - YouTube")).toBe(
      "DBMS Normalization 1NF 2NF 3NF"
    );
    expect(cleanYouTubeTitle("   ")).toBe("Untitled YouTube Video");
  });
});
