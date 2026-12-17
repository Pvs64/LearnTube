import type { ExtensionMessage } from "@learntube/shared";
import { extractYouTubeMetadataFromDocument } from "./metadata";

let lastFingerprint = "";
let debounceTimer: number | undefined;

function sendMessageSafely(message: ExtensionMessage): void {
  try {
    void chrome.runtime.sendMessage(message).catch(() => {
      // Side panel or service worker may be waking up; ignore transient disconnect.
    });
  } catch {
    // Extension context invalidated after reload/update.
  }
}

function publishCurrentVideoState(): void {
  const currentUrl = window.location.href;
  const metadata = extractYouTubeMetadataFromDocument(currentUrl, document);

  if (!metadata) {
    const clearedFingerprint = `CLEARED:${currentUrl}`;
    if (lastFingerprint === clearedFingerprint) {
      return;
    }
    lastFingerprint = clearedFingerprint;
    sendMessageSafely({
      type: "VIDEO_CLEARED",
      payload: { url: currentUrl, reason: "not-a-video" }
    });
    return;
  }

  const fingerprint = `${metadata.videoId}|${metadata.title}|${metadata.channelName ?? ""}`;
  if (lastFingerprint === fingerprint) {
    return;
  }
  lastFingerprint = fingerprint;

  sendMessageSafely({
    type: "VIDEO_DETECTED",
    payload: metadata
  });
}

function scheduleDetection(delayMs = 180): void {
  if (debounceTimer !== undefined) {
    window.clearTimeout(debounceTimer);
  }
  debounceTimer = window.setTimeout(() => {
    publishCurrentVideoState();
  }, delayMs);
}

function initYouTubeDetector(): void {
  publishCurrentVideoState();

  window.addEventListener("yt-navigate-finish", () => {
    // Reset fingerprint on navigation and poll briefly so updated title/channel DOM settles.
    lastFingerprint = "";
    scheduleDetection(150);
    window.setTimeout(() => publishCurrentVideoState(), 650);
  });

  window.addEventListener("yt-page-data-updated", () => {
    scheduleDetection(120);
  });

  window.addEventListener("popstate", () => {
    lastFingerprint = "";
    scheduleDetection(150);
  });

  const titleEl = document.querySelector("title");
  if (titleEl) {
    const observer = new MutationObserver(() => {
      scheduleDetection(150);
    });
    observer.observe(titleEl, { childList: true, characterData: true, subtree: true });
  }

  chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
    if (message?.type === "REQUEST_ACTIVE_VIDEO") {
      const metadata = extractYouTubeMetadataFromDocument(window.location.href, document);
      sendResponse({ metadata });
      return false;
    }

    if (message?.type === "SEEK_VIDEO") {
      const videoElement = document.querySelector("video");
      if (videoElement && Number.isFinite(message.payload.seconds)) {
        videoElement.currentTime = Math.max(0, message.payload.seconds);
        void videoElement.play().catch(() => {});
        sendResponse({ ok: true });
      } else {
        sendResponse({ ok: false });
      }
      return false;
    }
    return false;
  });
}

initYouTubeDetector();
