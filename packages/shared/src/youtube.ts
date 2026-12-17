export interface ParsedYouTubeVideo {
  videoId: string;
  canonicalUrl: string;
  thumbnailUrl: string;
  isShorts: boolean;
}

const YOUTUBE_VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be"
]);

/**
 * Validates whether a string matches YouTube's standard 11-character video ID format.
 */
export function isValidYouTubeVideoId(videoId: string | null | undefined): videoId is string {
  return typeof videoId === "string" && YOUTUBE_VIDEO_ID_PATTERN.test(videoId);
}

/**
 * Builds the canonical watch URL for a validated YouTube video ID.
 */
export function buildYouTubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

/**
 * Builds the standard HQ thumbnail URL for a YouTube video ID.
 */
export function buildYouTubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

/**
 * Parses a YouTube URL (watch, shorts, live, or youtu.be) and returns normalized video info,
 * or null if the URL does not refer to a specific playable YouTube video.
 */
export function parseYouTubeVideoUrl(rawUrl: string): ParsedYouTubeVideo | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(hostname)) {
    return null;
  }

  let videoId: string | null = null;
  let isShorts = false;

  if (hostname === "youtu.be") {
    const candidate = parsed.pathname.split("/").filter(Boolean)[0] ?? null;
    videoId = isValidYouTubeVideoId(candidate) ? candidate : null;
  } else {
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (parsed.pathname === "/watch") {
      const candidate = parsed.searchParams.get("v");
      videoId = isValidYouTubeVideoId(candidate) ? candidate : null;
    } else if (segments[0] === "shorts" && isValidYouTubeVideoId(segments[1])) {
      videoId = segments[1];
      isShorts = true;
    } else if (segments[0] === "live" && isValidYouTubeVideoId(segments[1])) {
      videoId = segments[1];
    } else if (segments[0] === "embed" && isValidYouTubeVideoId(segments[1])) {
      videoId = segments[1];
    }
  }

  if (!videoId) {
    return null;
  }

  return {
    videoId,
    canonicalUrl: buildYouTubeWatchUrl(videoId),
    thumbnailUrl: buildYouTubeThumbnailUrl(videoId),
    isShorts
  };
}

/**
 * Normalizes a YouTube page title by stripping the trailing " - YouTube" suffix.
 */
export function cleanYouTubeTitle(rawTitle: string | null | undefined): string {
  if (!rawTitle) {
    return "Untitled YouTube Video";
  }
  const cleaned = rawTitle.replace(/\s*-\s*YouTube\s*$/i, "").trim();
  return cleaned.length > 0 ? cleaned : "Untitled YouTube Video";
}
