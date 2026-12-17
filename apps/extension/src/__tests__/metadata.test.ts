import { describe, expect, it } from "vitest";
import { extractYouTubeMetadataFromDocument } from "../content/metadata";

function createMockDocument(
  title: string,
  selectorMap: Record<string, string>
): Document {
  return {
    title,
    querySelector(selector: string) {
      const value = selectorMap[selector];
      return value !== undefined ? ({ textContent: value } as Element) : null;
    }
  } as unknown as Document;
}

describe("extractYouTubeMetadataFromDocument", () => {
  it("extracts watch title and channel name from DOM selectors", () => {
    const doc = createMockDocument("Ignored Fallback - YouTube", {
      "ytd-watch-metadata h1 yt-formatted-string": "Database Indexing Explained",
      "ytd-watch-metadata #owner #channel-name a": "CS Academy"
    });

    const metadata = extractYouTubeMetadataFromDocument(
      "https://www.youtube.com/watch?v=xYz12345678",
      doc
    );

    expect(metadata).not.toBeNull();
    expect(metadata?.videoId).toBe("xYz12345678");
    expect(metadata?.title).toBe("Database Indexing Explained");
    expect(metadata?.channelName).toBe("CS Academy");
    expect(metadata?.isShorts).toBe(false);
  });

  it("falls back to cleaned document.title when watch DOM title is unavailable", () => {
    const doc = createMockDocument("Operating Systems Lecture 4 - YouTube", {});
    const metadata = extractYouTubeMetadataFromDocument(
      "https://www.youtube.com/watch?v=xYz12345678",
      doc
    );

    expect(metadata?.title).toBe("Operating Systems Lecture 4");
    expect(metadata?.channelName).toBeUndefined();
  });

  it("returns null on non-video URLs", () => {
    const doc = createMockDocument("YouTube", {});
    expect(extractYouTubeMetadataFromDocument("https://www.youtube.com/feed/subscriptions", doc)).toBeNull();
  });
});
