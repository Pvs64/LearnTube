import type { ExtensionTabId, OutputLanguage, YouTubeVideoMetadata } from "@learntube/shared";
import {
  BookOpen,
  FileText,
  FolderKanban,
  HelpCircle,
  Layers,
  MessageSquareText,
  Sparkles,
  type LucideIcon
} from "lucide-react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";

type FeatureTabId = Exclude<ExtensionTabId, "overview">;

interface FeatureMetadata {
  title: string;
  phase: string;
  summary: string;
  capabilities: readonly string[];
  icon: LucideIcon;
}

const FEATURE_META: Record<FeatureTabId, FeatureMetadata> = {
  transcript: {
    title: "Transcript Engine",
    phase: "Phase 3 & 4",
    summary:
      "Obtain timestamped transcripts via authorized audio/text uploads or licensed third-party providers.",
    capabilities: [
      "Route A: Upload authorized audio or transcript files",
      "Route B: Licensed transcript provider normalization",
      "Paragraph segmentation, search & timestamp jump",
      "Original, normalized & English/Hinglish views"
    ],
    icon: FileText
  },
  summary: {
    title: "AI Summary",
    phase: "Phase 5",
    summary: "Hierarchical lecture summarization tailored to your chosen depth and language.",
    capabilities: [
      "Quick, Standard & Detailed summary modes",
      "Topic-wise & chapter-wise breakdowns",
      "Key takeaways with copy & save controls"
    ],
    icon: Sparkles
  },
  notes: {
    title: "Structured Notes",
    phase: "Phase 5",
    summary: "Exam-oriented study notes generated directly from segmented video transcripts.",
    capabilities: [
      "Definitions, core concepts & formulas",
      "Technical explanations & real-world examples",
      "Clickable timestamp references"
    ],
    icon: BookOpen
  },
  "ask-ai": {
    title: "Ask AI (RAG)",
    phase: "Phase 6",
    summary: "Transcript-grounded conversational assistant powered by hybrid semantic & keyword RAG.",
    capabilities: [
      "Answers grounded in retrieved transcript chunks",
      "Source timestamp citations for every response",
      "Clear indicator when going beyond video scope"
    ],
    icon: MessageSquareText
  },
  flashcards: {
    title: "Flashcards",
    phase: "Phase 7",
    summary: "Active recall revision cards automatically extracted from the current lecture.",
    capabilities: [
      "Interactive flip cards grouped by topic",
      "Difficulty levels, shuffle & favorites",
      "Known / unknown revision tracking"
    ],
    icon: Layers
  },
  quiz: {
    title: "Practice Quiz",
    phase: "Phase 7",
    summary: "Multiple-choice assessments with detailed explanations and weak-topic detection.",
    capabilities: [
      "Configurable question count, topic & difficulty",
      "Step-by-step answer explanations",
      "Quiz score history & weak-topic highlights"
    ],
    icon: HelpCircle
  },
  library: {
    title: "Learning Library",
    phase: "Phase 8",
    summary: "Organize saved videos, transcripts, summaries, notes, flashcards, and quizzes.",
    capabilities: [
      "Subject folders & search filtering",
      "Recently viewed videos & session resume",
      "User-owned data isolation & deletion controls"
    ],
    icon: FolderKanban
  }
};

interface FeatureTabViewProps {
  tabId: FeatureTabId;
  video: YouTubeVideoMetadata | null;
  outputLanguage: OutputLanguage;
  onBackToOverview: () => void;
}

export function FeatureTabView({
  tabId,
  video,
  outputLanguage,
  onBackToOverview
}: FeatureTabViewProps): React.JSX.Element {
  const meta = FEATURE_META[tabId];
  const Icon = meta.icon;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary/15 text-primary">
              <Icon className="h-4 w-4" />
            </span>
            {meta.title}
          </CardTitle>
          <Badge variant="outline">{meta.phase}</Badge>
        </div>
        <CardDescription>{meta.summary}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="rounded-md border border-border bg-muted/40 p-2.5 text-[11px]">
          <div className="flex items-center justify-between text-muted-foreground">
            <span>Selected Video</span>
            <span className="font-mono">{video ? video.videoId : "None"}</span>
          </div>
          <p className="mt-1 truncate font-medium text-foreground">
            {video ? video.title : "Open a YouTube video to attach context"}
          </p>
          <p className="mt-1 text-muted-foreground">
            Language:{" "}
            <span className="font-medium text-foreground">
              {outputLanguage === "hinglish" ? "Hinglish (Roman)" : "English"}
            </span>
          </p>
        </div>

        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Planned Capabilities
          </p>
          <ul className="space-y-1.5 text-xs text-muted-foreground">
            {meta.capabilities.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <Button variant="outline" size="sm" className="w-full" onClick={onBackToOverview}>
          Back to Overview
        </Button>
      </CardContent>
    </Card>
  );
}
