import { beforeEach, describe, expect, it } from "vitest";
import { useExtensionStore } from "../sidepanel/store/useExtensionStore";

describe("useExtensionStore", () => {
  beforeEach(() => {
    useExtensionStore.setState({
      activeVideo: null,
      activeTab: "overview",
      outputLanguage: "english",
      processingStatus: "idle",
      statusMessage: "Open any YouTube video to get started",
      settingsOpen: false
    });
  });

  it("updates processingStatus when active video changes", () => {
    useExtensionStore.getState().setActiveVideo({
      videoId: "dQw4w9WgXcQ",
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      title: "Sample Lecture",
      channelName: "Test Channel",
      thumbnailUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
      isShorts: false,
      detectedAt: "2026-12-17T00:00:00.000Z"
    });

    const state = useExtensionStore.getState();
    expect(state.processingStatus).toBe("ready");
    expect(state.statusMessage).toContain("Sample Lecture");

    useExtensionStore.getState().setActiveVideo(null);
    expect(useExtensionStore.getState().processingStatus).toBe("idle");
  });

  it("switches active tabs and output language cleanly", () => {
    useExtensionStore.getState().setActiveTab("ask-ai");
    useExtensionStore.getState().setOutputLanguage("hinglish");

    const state = useExtensionStore.getState();
    expect(state.activeTab).toBe("ask-ai");
    expect(state.outputLanguage).toBe("hinglish");
  });
});
