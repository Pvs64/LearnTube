import type {
  ExtensionTabId,
  LearningAnalyticsDto,
  OutputLanguage,
  ReviewRating,
  YouTubeVideoMetadata
} from "@learntube/shared";
import {
  Bell,
  BookOpen,
  Brain,
  FileText,
  Flame,
  HelpCircle,
  Layers,
  MessageSquareText,
  Sparkles,
  TrendingUp,
  Upload
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { useAuthSession } from "../context/AuthContext";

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
}[] = [
  {
    tab: "transcript",
    title: "Transcript",
    description: "Authorized upload or licensed transcript with timestamps",
    icon: FileText
  },
  {
    tab: "summary",
    title: "AI Summary",
    description: "Quick, standard, detailed & chapter-wise summaries",
    icon: Sparkles
  },
  {
    tab: "notes",
    title: "Structured Notes",
    description: "Definitions, concepts, formulas & exam notes",
    icon: BookOpen
  },
  {
    tab: "ask-ai",
    title: "Ask AI",
    description: "Transcript-grounded Q&A with timestamp citations",
    icon: MessageSquareText
  },
  {
    tab: "flashcards",
    title: "Flashcards",
    description: "Active recall cards with spaced repetition",
    icon: Layers
  },
  {
    tab: "quiz",
    title: "MCQ Quiz",
    description: "Topic-aware practice quizzes & explanations",
    icon: HelpCircle
  }
];

export function OverviewTab({
  video,
  outputLanguage,
  onNavigateTab
}: OverviewTabProps): React.JSX.Element {
  const { apiClient, isSignedIn } = useAuthSession();
  const [analytics, setAnalytics] = useState<LearningAnalyticsDto | null>(null);
  const [revealDueAnswer, setRevealDueAnswer] = useState(false);

  const refreshAnalytics = useCallback(async () => {
    if (!apiClient || !isSignedIn) return;
    try {
      const data = await apiClient.getLearningAnalytics();
      setAnalytics(data);
    } catch {
      // Ignore offline errors.
    }
  }, [apiClient, isSignedIn]);

  useEffect(() => {
    void refreshAnalytics();
  }, [refreshAnalytics]);

  const handleSrsReview = async (cardId: string, rating: ReviewRating) => {
    if (!apiClient) return;
    try {
      await apiClient.reviewSpacedRepetitionCard(cardId, rating);
      setRevealDueAnswer(false);
      await refreshAnalytics();
    } catch {
      // Non-blocking.
    }
  };

  const firstDueCard = analytics?.dueFlashcards[0];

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

      {analytics && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-1.5">
                <TrendingUp className="h-4 w-4 text-primary" />
                Learning Analytics
              </CardTitle>
              <Badge variant="secondary" className="gap-1">
                <Flame className="h-3 w-3 text-amber-400" />
                {analytics.currentStreakDays}d streak
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded border border-border bg-background/60 p-2">
                <p className="text-sm font-bold text-foreground">{analytics.videosProcessed}</p>
                <p className="text-[10px] text-muted-foreground">Videos</p>
              </div>
              <div className="rounded border border-border bg-background/60 p-2">
                <p className="text-sm font-bold text-foreground">
                  {analytics.averageQuizScorePercent}%
                </p>
                <p className="text-[10px] text-muted-foreground">Quiz Avg</p>
              </div>
              <div className="rounded border border-border bg-background/60 p-2">
                <p className="text-sm font-bold text-foreground">
                  {analytics.masteredFlashcards}/{analytics.totalFlashcards}
                </p>
                <p className="text-[10px] text-muted-foreground">Mastered</p>
              </div>
            </div>

            {analytics.weakTopics.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[10px] text-muted-foreground">Weak topics:</span>
                {analytics.weakTopics.slice(0, 4).map((t) => (
                  <Badge key={t} variant="warning" className="text-[10px]">
                    {t}
                  </Badge>
                ))}
              </div>
            )}

            {analytics.recommendations.length > 0 && (
              <div className="space-y-1 border-t border-border pt-2">
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <Bell className="h-3 w-3 text-primary" />
                  Recommended Revision
                </p>
                {analytics.recommendations.slice(0, 2).map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded border border-border/60 bg-background/50 p-2 text-[11px] text-muted-foreground"
                  >
                    {rec.reason}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {firstDueCard && (
        <Card className="border-primary/40">
          <CardHeader className="pb-1.5">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-1.5">
                <Brain className="h-4 w-4 text-primary" />
                Spaced Repetition Due ({analytics?.dueFlashcardsCount})
              </CardTitle>
              <Badge variant="outline">{firstDueCard.topic}</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <p className="font-medium text-foreground">{firstDueCard.question}</p>
            {revealDueAnswer ? (
              <>
                <p className="rounded border border-border bg-muted/40 p-2 text-muted-foreground">
                  {firstDueCard.answer}
                </p>
                <div className="grid grid-cols-4 gap-1">
                  {(["again", "hard", "good", "easy"] as const).map((rating) => (
                    <Button
                      key={rating}
                      size="sm"
                      variant={rating === "good" ? "default" : "outline"}
                      className="capitalize text-[11px]"
                      onClick={() => void handleSrsReview(firstDueCard.id, rating)}
                    >
                      {rating}
                    </Button>
                  ))}
                </div>
              </>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                className="w-full"
                onClick={() => setRevealDueAnswer(true)}
              >
                Show Answer
              </Button>
            )}
          </CardContent>
        </Card>
      )}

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
                <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary/15 text-primary">
                  <Icon className="h-3.5 w-3.5" />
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
