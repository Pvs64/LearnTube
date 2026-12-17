import { Header } from "./components/Header";
import { NavigationTabs } from "./components/NavigationTabs";
import { SettingsPanel } from "./components/SettingsPanel";
import { StatusBar } from "./components/StatusBar";
import { VideoInfoCard } from "./components/VideoInfoCard";
import { useActiveVideoSync } from "./hooks/useActiveVideoSync";
import { useExtensionStore } from "./store/useExtensionStore";
import { FeatureTabView } from "./tabs/FeatureTabView";
import { OverviewTab } from "./tabs/OverviewTab";

export function App(): React.JSX.Element {
  const { refreshVideo } = useActiveVideoSync();

  const activeVideo = useExtensionStore((s) => s.activeVideo);
  const activeTab = useExtensionStore((s) => s.activeTab);
  const outputLanguage = useExtensionStore((s) => s.outputLanguage);
  const processingStatus = useExtensionStore((s) => s.processingStatus);
  const statusMessage = useExtensionStore((s) => s.statusMessage);
  const settingsOpen = useExtensionStore((s) => s.settingsOpen);

  const setActiveTab = useExtensionStore((s) => s.setActiveTab);
  const setOutputLanguage = useExtensionStore((s) => s.setOutputLanguage);
  const setSettingsOpen = useExtensionStore((s) => s.setSettingsOpen);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Header
        outputLanguage={outputLanguage}
        onLanguageChange={setOutputLanguage}
        onRefreshVideo={refreshVideo}
        settingsOpen={settingsOpen}
        onToggleSettings={() => setSettingsOpen(!settingsOpen)}
      />

      {!settingsOpen && (
        <NavigationTabs activeTab={activeTab} onSelectTab={setActiveTab} />
      )}

      <main className="flex-1 space-y-3 overflow-y-auto p-3.5">
        {settingsOpen ? (
          <SettingsPanel
            outputLanguage={outputLanguage}
            onLanguageChange={setOutputLanguage}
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
