import {
  cleanYouTubeTitle,
  parseYouTubeVideoUrl,
  type ExtensionMessage,
  type YouTubeVideoMetadata
} from "@learntube/shared";
import { STORAGE_KEYS } from "../lib/storage";

type VideosByTabMap = Record<string, YouTubeVideoMetadata>;

async function getVideosByTab(): Promise<VideosByTabMap> {
  const result = await chrome.storage.session.get(STORAGE_KEYS.VIDEOS_BY_TAB);
  return (result[STORAGE_KEYS.VIDEOS_BY_TAB] as VideosByTabMap | undefined) ?? {};
}

async function setVideosByTab(map: VideosByTabMap): Promise<void> {
  await chrome.storage.session.set({ [STORAGE_KEYS.VIDEOS_BY_TAB]: map });
}

async function setActiveVideo(metadata: YouTubeVideoMetadata | null): Promise<void> {
  await chrome.storage.session.set({ [STORAGE_KEYS.ACTIVE_VIDEO]: metadata });
  const message: ExtensionMessage = {
    type: "ACTIVE_VIDEO_UPDATED",
    payload: metadata
  };
  void chrome.runtime.sendMessage(message).catch(() => {
    // Side panel may not be open yet.
  });
}

async function resolveVideoForTab(tab: chrome.tabs.Tab): Promise<YouTubeVideoMetadata | null> {
  if (tab.id === undefined) {
    return null;
  }

  const videosByTab = await getVideosByTab();
  const cached = videosByTab[String(tab.id)];

  if (tab.url) {
    const parsed = parseYouTubeVideoUrl(tab.url);
    if (!parsed) {
      if (cached) {
        delete videosByTab[String(tab.id)];
        await setVideosByTab(videosByTab);
      }
      return null;
    }

    // Try asking the live content script for rich DOM metadata (title + channel).
    try {
      const response = (await chrome.tabs.sendMessage(tab.id, {
        type: "REQUEST_ACTIVE_VIDEO"
      } satisfies ExtensionMessage)) as { metadata?: YouTubeVideoMetadata | null } | undefined;

      if (response?.metadata) {
        videosByTab[String(tab.id)] = response.metadata;
        await setVideosByTab(videosByTab);
        return response.metadata;
      }
    } catch {
      // Content script may not be injected yet (e.g. tab opened prior to install).
    }

    if (cached && cached.videoId === parsed.videoId) {
      return cached;
    }

    const fallback: YouTubeVideoMetadata = {
      videoId: parsed.videoId,
      url: parsed.canonicalUrl,
      title: cleanYouTubeTitle(tab.title),
      thumbnailUrl: parsed.thumbnailUrl,
      isShorts: parsed.isShorts,
      detectedAt: new Date().toISOString()
    };
    videosByTab[String(tab.id)] = fallback;
    await setVideosByTab(videosByTab);
    return fallback;
  }

  return cached ?? null;
}

async function syncActiveTabVideo(): Promise<YouTubeVideoMetadata | null> {
  const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!activeTab) {
    await setActiveVideo(null);
    return null;
  }
  const metadata = await resolveVideoForTab(activeTab);
  await setActiveVideo(metadata);
  return metadata;
}

chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((err) => console.error("Failed to configure side panel behavior:", err));
  void syncActiveTabVideo();
});

chrome.runtime.onStartup.addListener(() => {
  void chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((err) => console.error("Failed to configure side panel behavior:", err));
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    const metadata = await resolveVideoForTab(tab);
    await setActiveVideo(metadata);
  } catch {
    await setActiveVideo(null);
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (!changeInfo.url && !changeInfo.title && changeInfo.status !== "complete") {
    return;
  }
  if (!tab.active) {
    return;
  }
  const metadata = await resolveVideoForTab(tab);
  await setActiveVideo(metadata);
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const videosByTab = await getVideosByTab();
  if (videosByTab[String(tabId)]) {
    delete videosByTab[String(tabId)];
    await setVideosByTab(videosByTab);
  }
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
  if (message?.type === "VIDEO_DETECTED") {
    const tabId = sender.tab?.id;
    void (async () => {
      if (tabId !== undefined) {
        const videosByTab = await getVideosByTab();
        videosByTab[String(tabId)] = message.payload;
        await setVideosByTab(videosByTab);
      }
      if (sender.tab?.active) {
        await setActiveVideo(message.payload);
      }
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (message?.type === "VIDEO_CLEARED") {
    const tabId = sender.tab?.id;
    void (async () => {
      if (tabId !== undefined) {
        const videosByTab = await getVideosByTab();
        delete videosByTab[String(tabId)];
        await setVideosByTab(videosByTab);
      }
      if (sender.tab?.active) {
        await setActiveVideo(null);
      }
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (message?.type === "REQUEST_ACTIVE_VIDEO") {
    void (async () => {
      const metadata = await syncActiveTabVideo();
      sendResponse({ metadata });
    })();
    return true;
  }

  if (message?.type === "SEEK_VIDEO") {
    void (async () => {
      const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (activeTab?.id !== undefined) {
        try {
          await chrome.tabs.sendMessage(activeTab.id, message);
          sendResponse({ ok: true });
          return;
        } catch {
          // Content script unavailable on non-YouTube tab.
        }
      }
      sendResponse({ ok: false });
    })();
    return true;
  }

  return false;
});
