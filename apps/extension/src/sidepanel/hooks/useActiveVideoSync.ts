import type { ExtensionMessage, YouTubeVideoMetadata } from "@learntube/shared";
import { useCallback, useEffect } from "react";
import { STORAGE_KEYS } from "../../lib/storage";
import { useExtensionStore } from "../store/useExtensionStore";

/**
 * Synchronizes the side panel store with active YouTube video changes from
 * the background service worker and Chrome session storage.
 */
export function useActiveVideoSync(): { refreshVideo: () => void } {
  const setActiveVideo = useExtensionStore((s) => s.setActiveVideo);
  const setProcessingStatus = useExtensionStore((s) => s.setProcessingStatus);
  const hydratePreferences = useExtensionStore((s) => s.hydratePreferences);

  const requestActiveVideo = useCallback(() => {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
      return;
    }
    setProcessingStatus("detecting", "Checking active tab for YouTube video...");
    void chrome.runtime
      .sendMessage({ type: "REQUEST_ACTIVE_VIDEO" } satisfies ExtensionMessage)
      .then((response: { metadata?: YouTubeVideoMetadata | null } | undefined) => {
        setActiveVideo(response?.metadata ?? null);
      })
      .catch(() => {
        setActiveVideo(null);
      });
  }, [setActiveVideo, setProcessingStatus]);

  useEffect(() => {
    void hydratePreferences();

    if (typeof chrome === "undefined") {
      return;
    }

    // Hydrate from session storage immediately while requesting fresh metadata.
    if (chrome.storage?.session) {
      void chrome.storage.session
        .get(STORAGE_KEYS.ACTIVE_VIDEO)
        .then((res) => {
          const cached = res[STORAGE_KEYS.ACTIVE_VIDEO] as YouTubeVideoMetadata | null | undefined;
          if (cached !== undefined) {
            setActiveVideo(cached);
          }
        })
        .catch(() => {});
    }

    requestActiveVideo();

    const handleRuntimeMessage = (message: ExtensionMessage) => {
      if (message?.type === "ACTIVE_VIDEO_UPDATED") {
        setActiveVideo(message.payload);
      }
    };

    const handleStorageChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string
    ) => {
      const activeVideoChange = changes[STORAGE_KEYS.ACTIVE_VIDEO];
      if (areaName === "session" && activeVideoChange) {
        const nextVideo =
          (activeVideoChange.newValue as YouTubeVideoMetadata | null | undefined) ?? null;
        setActiveVideo(nextVideo);
      }
    };

    chrome.runtime.onMessage.addListener(handleRuntimeMessage);
    chrome.storage?.onChanged?.addListener(handleStorageChange);

    return () => {
      chrome.runtime.onMessage.removeListener(handleRuntimeMessage);
      chrome.storage?.onChanged?.removeListener(handleStorageChange);
    };
  }, [hydratePreferences, requestActiveVideo, setActiveVideo]);

  return { refreshVideo: requestActiveVideo };
}
