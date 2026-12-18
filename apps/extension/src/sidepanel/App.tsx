import type { OutputLanguage } from "@learntube/shared";
import { useEffect } from "react";
import { Header } from "./components/Header";
import { NavigationTabs } from "./components/NavigationTabs";
import { SettingsPanel } from "./components/SettingsPanel";
import { StatusBar } from "./components/StatusBar";
import { VideoInfoCard } from "./components/VideoInfoCard";
import { ExtensionAuthProvider, useAuthSession } from "./context/AuthContext";
import { useActiveVideoSync } from "./hooks/useActiveVideoSync";
import { useExtensionStore } from "./store/useExtensionStore";
import { AskAiTab } from "./tabs/AskAiTab";
import { FeatureTabView } from "./tabs/FeatureTabView";
import { FlashcardsTab } from "./tabs/FlashcardsTab";
import { NotesTab } from "./tabs/NotesTab";
import { OverviewTab } from "./tabs/OverviewTab";
import { QuizTab } from "./tabs/QuizTab";
import { SummaryTab } from "./tabs/SummaryTab";
import { TranscriptTab } from "./tabs/TranscriptTab";

function SidePanelShell(): React.JSX.Element {
  const { refreshVideo } = useActiveVideoSync();
  const { apiClient, isSignedIn, profile } = useAuthSession();

  const activeVideo = useExtensionStore((s) => s.activeVideo);
  const activeTab = useExtensionStore((s) => s.activeTab);
  const outputLanguage = useExtensionStore((s) => s.outputLanguage);
  const processingStatus = useExtensionStore((s) => s.processingStatus);
  const statusMessage = useExtensionStore((s) => s.statusMessage);
  const settingsOpen = useExtensionStore((s) => s.settingsOpen);

  const setActiveTab = useExtensionStore((s) => s.setActiveTab);
  const setOutputLanguage = useExtensionStore((s) => s.setOutputLanguage);
  const setSettingsOpen = useExtensionStore((s) => s.setSettingsOpen);

  useEffect(() => {
    if (profile?.preferences.outputLanguage) {
      setOutputLanguage(profile.preferences.outputLanguage);
    }
  }, [profile?.preferences.outputLanguage, setOutputLanguage]);

  useEffect(() => {
    if (!apiClient || !isSignedIn || !activeVideo) {
      return;
    }

    void apiClient
      .upsertVideo({
        videoId: activeVideo.videoId,
        url: activeVideo.url,
        title: activeVideo.title,
        channelName: activeVideo.channelName,
        thumbnailUrl: activeVideo.thumbnailUrl,
        isShorts: activeVideo.isShorts
      })
      .catch(() => {
        // Non-blocking sync; API may be offline in local extension-only testing.
      });
  }, [activeVideo, apiClient, isSignedIn]);

  const handleLanguageChange = (language: OutputLanguage) => {
    setOutputLanguage(language);
    if (apiClient && isSignedIn) {
      void apiClient.updatePreferences({ outputLanguage: language }).catch(() => {});
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Header
        outputLanguage={outputLanguage}
        onLanguageChange={handleLanguageChange}
        onRefreshVideo={refreshVideo}
        settingsOpen={settingsOpen}
        onToggleSettings={() => setSettingsOpen(!settingsOpen)}
      />

      {!settingsOpen && <NavigationTabs activeTab={activeTab} onSelectTab={setActiveTab} />}

      <main className="flex-1 space-y-3 overflow-y-auto p-3.5">
        {settingsOpen ? (
          <SettingsPanel
            outputLanguage={outputLanguage}
            onLanguageChange={handleLanguageChange}
            onClose={() => setSettingsOpen(false)}
          />
        ) : (
          <>
            <VideoInfoCard video={activeVideo} onRefresh={refreshVideo} />

            {activeTab === "overview" ? (
              <OverviewTab
                video={activeVideo}
                outputLanguage={outputLanguage}
                onNavigateTab={setActiveTab}
              />
            ) : activeTab === "transcript" ? (
              <TranscriptTab video={activeVideo} />
            ) : activeTab === "summary" ? (
              <SummaryTab video={activeVideo} />
            ) : activeTab === "notes" ? (
              <NotesTab video={activeVideo} />
            ) : activeTab === "ask-ai" ? (
              <AskAiTab video={activeVideo} />
            ) : activeTab === "flashcards" ? (
              <FlashcardsTab video={activeVideo} />
            ) : activeTab === "quiz" ? (
              <QuizTab video={activeVideo} />
            ) : (
              <FeatureTabView
                tabId={activeTab}
                video={activeVideo}
                outputLanguage={outputLanguage}
                onBackToOverview={() => setActiveTab("overview")}
              />
            )}
          </>
        )}
      </main>

      <StatusBar
        status={processingStatus}
        message={statusMessage}
        outputLanguage={outputLanguage}
      />
    </div>
  );
}

export function App(): React.JSX.Element {
  return (
    <ExtensionAuthProvider>
      <SidePanelShell />
    </ExtensionAuthProvider>
  );
}
