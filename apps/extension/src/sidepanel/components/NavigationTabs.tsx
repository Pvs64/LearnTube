import { EXTENSION_TABS, type ExtensionTabId } from "@learntube/shared";
import {
  BookOpen,
  FileText,
  FolderKanban,
  HelpCircle,
  Layers,
  LayoutDashboard,
  MessageSquareText,
  Sparkles,
  type LucideIcon
} from "lucide-react";
import { cn } from "../../lib/cn";

const TAB_ICONS: Record<ExtensionTabId, LucideIcon> = {
  overview: LayoutDashboard,
  transcript: FileText,
  summary: Sparkles,
  notes: BookOpen,
  "ask-ai": MessageSquareText,
  flashcards: Layers,
  quiz: HelpCircle,
  library: FolderKanban
};

interface NavigationTabsProps {
  activeTab: ExtensionTabId;
  onSelectTab: (tab: ExtensionTabId) => void;
}

export function NavigationTabs({
  activeTab,
  onSelectTab
}: NavigationTabsProps): React.JSX.Element {
  return (
    <nav
      aria-label="LearnTube AI sections"
      className="border-b border-border bg-background px-2.5 py-2"
    >
      <div className="grid grid-cols-4 gap-1">
        {EXTENSION_TABS.map((tab) => {
          const Icon = TAB_ICONS[tab.id];
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              title={tab.purpose}
              onClick={() => onSelectTab(tab.id)}
              className={cn(
                "flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors",
                isActive
                  ? "bg-primary/15 text-primary border border-primary/30"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground border border-transparent"
              )}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
