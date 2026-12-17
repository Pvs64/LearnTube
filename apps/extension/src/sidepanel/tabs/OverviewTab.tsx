import type { ExtensionTabId, OutputLanguage, YouTubeVideoMetadata } from "@learntube/shared";
import {
  BookOpen,
  FileText,
  HelpCircle,
  Layers,
  MessageSquareText,
  Sparkles,
  Upload
} from "lucide-react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";

interface OverviewTabProps {
  video: YouTubeVideoMetadata | null;
  outputLanguage: OutputLanguage;
  onNavigateTab: (tab: ExtensionTabId) => void;
}

const QUICK_ACTIONS: readonly {
  tab: ExtensionTabId;
  title: string;
  description: string;
  icon: typeof FileText;
  phase: string;
}[] = [
  {
    tab: "transcript",
    title: "Transcript",
    description: "Authorized upload or licensed transcript with timestamps",
    icon: FileText,
    phase: "Phase 3"
  },
  {
    tab: "summary",
    title: "AI Summary",
    description: "Quick, standard, detailed & chapter-wise summaries",
    icon: Sparkles,
    phase: "Phase 5"
  },
  {
    tab: "notes",
    title: "Structured Notes",
    description: "Definitions, concepts, formulas & exam notes",
    icon: BookOpen,
    phase: "Phase 5"
  },
  {
    tab: "ask-ai",
    title: "Ask AI",
    description: "Transcript-grounded Q&A with timestamp citations",
    icon: MessageSquareText,
    phase: "Phase 6"
  },
  {
    tab: "flashcards",
    title: "Flashcards",
    description: "Active recall cards with difficulty & known tracking",
    icon: Layers,
    phase: "Phase 7"
  },
  {
    tab: "quiz",
    title: "MCQ Quiz",
    description: "Topic-aware practice quizzes & explanations",
    icon: HelpCircle,
    phase: "Phase 7"
  }
];

export function OverviewTab({
  video,
  outputLanguage,
  onNavigateTab
}: OverviewTabProps): React.JSX.Element {
  return (
    <div className="space-y-3">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle>Learning Workspace</CardTitle>
            <Badge variant={video ? "success" : "outline"}>
              {video ? "Video Ready" : "Waiting for Video"}
            </Badge>
          </div>
          <CardDescription>
            {video
              ? `Ready to process "${video.title}" in ${
                  outputLanguage === "hinglish" ? "Hinglish" : "English"
                }.`
              : "Open a YouTube video in your active browser tab to link its metadata."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="default"
            disabled={!video}
            onClick={() => onNavigateTab("transcript")}
          >
            <Upload className="h-3.5 w-3.5" />
            Add / Fetch Transcript
          </Button>
          <Button size="sm" variant="outline" onClick={() => onNavigateTab("library")}>
            Open Library
          </Button>
        </CardContent>
      </Card>

      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Learning Tools
          </h3>
          <span className="text-[11px] text-muted-foreground">
            Output: {outputLanguage === "hinglish" ? "Hinglish" : "English"}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {QUICK_ACTIONS.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.tab}
                type="button"
                onClick={() => onNavigateTab(action.tab)}
                className="group flex flex-col justify-between rounded-lg border border-border bg-card p-2.5 text-left transition-colors hover:border-primary/50 hover:bg-accent/30"
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary/15 text-primary">
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <Badge variant="outline" className="text-[10px]">
                    {action.phase}
                  </Badge>
                </div>
                <div className="mt-2">
                  <p className="text-xs font-semibold text-foreground group-hover:text-primary">
                    {action.title}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                    {action.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
