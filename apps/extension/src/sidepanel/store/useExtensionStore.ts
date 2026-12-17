import type {
  ExtensionTabId,
  OutputLanguage,
  ProcessingStatus,
  YouTubeVideoMetadata
} from "@learntube/shared";
import { create } from "zustand";
import { STORAGE_KEYS } from "../../lib/storage";

export interface ExtensionState {
  activeVideo: YouTubeVideoMetadata | null;
  activeTab: ExtensionTabId;
  outputLanguage: OutputLanguage;
  processingStatus: ProcessingStatus;
  statusMessage: string;
  settingsOpen: boolean;
  setActiveVideo: (video: YouTubeVideoMetadata | null) => void;
  setActiveTab: (tab: ExtensionTabId) => void;
  setOutputLanguage: (language: OutputLanguage) => void;
  setProcessingStatus: (status: ProcessingStatus, message?: string) => void;
  setSettingsOpen: (open: boolean) => void;
  hydratePreferences: () => Promise<void>;
}

interface StoredPreferences {
  outputLanguage?: OutputLanguage;
}

export const useExtensionStore = create<ExtensionState>((set) => ({
  activeVideo: null,
  activeTab: "overview",
  outputLanguage: "english",
  processingStatus: "idle",
  statusMessage: "Open any YouTube video to get started",
  settingsOpen: false,

  setActiveVideo: (video) =>
    set((state) => ({
      activeVideo: video,
      processingStatus: video ? "ready" : "idle",
      statusMessage: video
        ? `Detected: ${video.title}`
        : "Open any YouTube video to get started",
      activeTab: state.activeTab
    })),

  setActiveTab: (activeTab) => set({ activeTab }),

  setOutputLanguage: (outputLanguage) => {
    set({ outputLanguage });
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      void chrome.storage.local.set({
        [STORAGE_KEYS.PREFERENCES]: { outputLanguage } satisfies StoredPreferences
      });
    }
  },

  setProcessingStatus: (processingStatus, statusMessage) =>
    set((state) => ({
      processingStatus,
      statusMessage: statusMessage ?? state.statusMessage
    })),

  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),

  hydratePreferences: async () => {
    if (typeof chrome === "undefined" || !chrome.storage?.local) {
      return;
    }
    try {
      const result = await chrome.storage.local.get(STORAGE_KEYS.PREFERENCES);
      const prefs = result[STORAGE_KEYS.PREFERENCES] as StoredPreferences | undefined;
      if (prefs?.outputLanguage === "english" || prefs?.outputLanguage === "hinglish") {
        set({ outputLanguage: prefs.outputLanguage });
      }
    } catch {
      // Ignore storage errors in non-extension test environments.
    }
  }
}));
