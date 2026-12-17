import {
  cleanYouTubeTitle,
  parseYouTubeVideoUrl,
  type YouTubeVideoMetadata
} from "@learntube/shared";

const WATCH_TITLE_SELECTORS = [
  "ytd-watch-metadata h1 yt-formatted-string",
  "#title h1 yt-formatted-string",
  "ytd-watch-metadata h1",
  "#above-the-fold #title h1"
] as const;

const SHORTS_TITLE_SELECTORS = [
  "ytd-reel-video-renderer[is-active] h2.title",
  "ytd-reel-video-renderer[is-active] .ytShortsVideoTitleViewModelShortsVideoTitle"
] as const;

const CHANNEL_SELECTORS = [
  "ytd-watch-metadata #owner #channel-name a",
  "#above-the-fold #owner #channel-name a",
  "ytd-reel-video-renderer[is-active] #channel-name a",
  "ytd-video-owner-renderer #channel-name a"
] as const;

function readFirstNonEmptyText(doc: Document, selectors: readonly string[]): string | undefined {
  for (const selector of selectors) {
    const el = doc.querySelector(selector);
    const text = el?.textContent?.trim();
    if (text) {
      return text;
    }
  }
  return undefined;
}

/**
 * Extracts normalized YouTube video metadata from a page URL and Document.
 * Returns null when the URL does not correspond to a playable YouTube video.
 */
export function extractYouTubeMetadataFromDocument(
  url: string,
  doc: Document
): YouTubeVideoMetadata | null {
  const parsed = parseYouTubeVideoUrl(url);
  if (!parsed) {
    return null;
  }

  const titleSelectors = parsed.isShorts ? SHORTS_TITLE_SELECTORS : WATCH_TITLE_SELECTORS;
  const domTitle = readFirstNonEmptyText(doc, titleSelectors);
  const title = domTitle ? cleanYouTubeTitle(domTitle) : cleanYouTubeTitle(doc.title);
  const channelName = readFirstNonEmptyText(doc, CHANNEL_SELECTORS);

  return {
    videoId: parsed.videoId,
    url: parsed.canonicalUrl,
    title,
    channelName,
    thumbnailUrl: parsed.thumbnailUrl,
    isShorts: parsed.isShorts,
    detectedAt: new Date().toISOString()
  };
}
