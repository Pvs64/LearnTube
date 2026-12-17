import { OUTPUT_LANGUAGES, type OutputLanguage } from "@learntube/shared";
import { GraduationCap, RefreshCw, Settings, UserCircle2 } from "lucide-react";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/cn";

interface HeaderProps {
  outputLanguage: OutputLanguage;
  onLanguageChange: (language: OutputLanguage) => void;
  onRefreshVideo: () => void;
  settingsOpen: boolean;
  onToggleSettings: () => void;
}

export function Header({
  outputLanguage,
  onLanguageChange,
  onRefreshVideo,
  settingsOpen,
  onToggleSettings
}: HeaderProps): React.JSX.Element {
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background/95 px-3.5 py-2.5 backdrop-blur">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
            <GraduationCap className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold tracking-tight text-foreground">
              LearnTube AI
            </h1>
            <p className="truncate text-[10px] text-muted-foreground">
              Turn Every Video Into a Learning Experience
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <div
            role="group"
            aria-label="Output language"
            className="flex items-center rounded-md border border-border bg-muted/60 p-0.5"
          >
            {OUTPUT_LANGUAGES.map((lang) => {
              const active = outputLanguage === lang.id;
              return (
                <button
                  key={lang.id}
                  type="button"
                  title={lang.description}
                  aria-pressed={active}
                  onClick={() => onLanguageChange(lang.id)}
                  className={cn(
                    "rounded px-2 py-1 text-[11px] font-medium transition-colors",
                    active
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {lang.label}
                </button>
              );
            })}
          </div>

          <Button
            variant="ghost"
            size="icon"
            title="Re-detect current YouTube video"
            aria-label="Re-detect current YouTube video"
            onClick={onRefreshVideo}
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>

          <Button
            variant={settingsOpen ? "secondary" : "ghost"}
            size="icon"
            title="User profile and settings"
            aria-label="User profile and settings"
            aria-expanded={settingsOpen}
            onClick={onToggleSettings}
          >
            {settingsOpen ? (
              <Settings className="h-4 w-4 text-primary" />
            ) : (
              <UserCircle2 className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>
    </header>
  );
}
