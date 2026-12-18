import {
  formatSecondsToTimestamp,
  type ExtensionMessage,
  type FlashcardDto,
  type FlashcardKnownStatus,
  type FlashcardSetDto,
  type QuizDifficultyFilter,
  type YouTubeVideoMetadata
} from "@learntube/shared";
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  HelpCircle,
  Layers,
  Loader2,
  RefreshCw,
  Shuffle,
  Sparkles,
  Star
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { triggerMaterialExportDownload } from "../../lib/downloadExport";
import { useAuthSession } from "../context/AuthContext";
import { useExtensionStore } from "../store/useExtensionStore";

interface FlashcardsTabProps {
  video: YouTubeVideoMetadata | null;
}

export function FlashcardsTab({ video }: FlashcardsTabProps): React.JSX.Element {
  const { apiClient, isSignedIn, openSignInPortal } = useAuthSession();
  const outputLanguage = useExtensionStore((s) => s.outputLanguage);
  const transcriptsByVideoId = useExtensionStore((s) => s.transcriptsByVideoId);
  const flashcardsByKey = useExtensionStore((s) => s.flashcardsByKey);
  const setFlashcardSet = useExtensionStore((s) => s.setFlashcardSet);
  const setActiveTab = useExtensionStore((s) => s.setActiveTab);
  const setProcessingStatus = useExtensionStore((s) => s.setProcessingStatus);

  const [difficulty, setDifficulty] = useState<QuizDifficultyFilter>("mixed");
  const [topicFilter, setTopicFilter] = useState<string>("all");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [shuffleOrder, setShuffleOrder] = useState<string[] | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const transcript = video ? (transcriptsByVideoId[video.videoId] ?? null) : null;
  const flashcardSet: FlashcardSetDto | null = video
    ? (flashcardsByKey[`${video.videoId}:${outputLanguage}`] ?? null)
    : null;

  useEffect(() => {
    setCurrentIdx(0);
    setIsFlipped(false);
    setTopicFilter("all");
    setShuffleOrder(null);
  }, [video?.videoId, outputLanguage]);

  useEffect(() => {
    if (!video || !apiClient || !isSignedIn || flashcardSet) return;
    let cancelled = false;
    void apiClient
      .getFlashcardSet(video.videoId, outputLanguage)
      .then((fetched) => {
        if (!cancelled) setFlashcardSet(video.videoId, outputLanguage, fetched);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [apiClient, flashcardSet, isSignedIn, outputLanguage, setFlashcardSet, video]);

  const filteredCards: FlashcardDto[] = useMemo(() => {
    if (!flashcardSet) return [];
    let list = flashcardSet.cards.filter((c) => {
      if (topicFilter !== "all" && c.topic !== topicFilter) return false;
      if (favoritesOnly && !c.isFavorite) return false;
      return true;
    });

    if (shuffleOrder) {
      const orderMap = new Map(shuffleOrder.map((id, i) => [id, i]));
      list = [...list].sort(
        (a, b) => (orderMap.get(a.id) ?? 999) - (orderMap.get(b.id) ?? 999)
      );
    }
    return list;
  }, [favoritesOnly, flashcardSet, shuffleOrder, topicFilter]);

  const activeCard = filteredCards[Math.min(currentIdx, Math.max(0, filteredCards.length - 1))];
  const knownCount = flashcardSet
    ? flashcardSet.cards.filter((c) => c.status === "known").length
    : 0;

  const handleSeek = (seconds: number) => {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) return;
    void chrome.runtime
      .sendMessage({ type: "SEEK_VIDEO", payload: { seconds } } satisfies ExtensionMessage)
      .catch(() => {});
  };

  const handleGenerate = async (forceRegenerate = false) => {
    if (!video) return;
    if (!apiClient || !isSignedIn) {
      setErrorMessage("Sign in via Clerk Sync Host in Settings to generate flashcards.");
      return;
    }

    setErrorMessage(null);
    setIsGenerating(true);
    setProcessingStatus("processing", "Generating active-recall flashcards...");

    try {
      const generated = await apiClient.generateFlashcards({
        videoId: video.videoId,
        language: outputLanguage,
        count: 10,
        difficulty,
        forceRegenerate
      });
      setFlashcardSet(video.videoId, outputLanguage, generated);
      setCurrentIdx(0);
      setIsFlipped(false);
      setShuffleOrder(null);
      setProcessingStatus("completed", "Flashcards ready");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to generate flashcards";
      setErrorMessage(message);
      setProcessingStatus("error", message);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleShuffle = () => {
    if (!flashcardSet) return;
    const ids = flashcardSet.cards.map((c) => c.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = ids[i];
      ids[i] = ids[j] as string;
      ids[j] = tmp as string;
    }
    setShuffleOrder(ids);
    setCurrentIdx(0);
    setIsFlipped(false);
  };

  const updateCardLocallyAndRemotely = async (
    card: FlashcardDto,
    patch: { status?: FlashcardKnownStatus; isFavorite?: boolean }
  ) => {
    if (!apiClient || !flashcardSet || !video) return;
    try {
      const updated = await apiClient.updateFlashcard(card.id, patch);
      setFlashcardSet(video.videoId, outputLanguage, {
        ...flashcardSet,
        cards: flashcardSet.cards.map((c) => (c.id === updated.id ? updated : c))
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to update flashcard");
    }
  };

  const handleToggleSaveSet = async () => {
    if (!apiClient || !flashcardSet || !video) return;
    try {
      const updated = await apiClient.toggleFlashcardSetSaved(
        flashcardSet.id,
        !flashcardSet.isSaved
      );
      setFlashcardSet(video.videoId, outputLanguage, updated);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to save flashcard set");
    }
  };

  if (!video) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Flashcards</CardTitle>
          <CardDescription>Open a YouTube video to generate revision flashcards.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-1.5">
              <Layers className="h-4 w-4 text-primary" />
              Flashcards
            </CardTitle>
            <Badge variant="outline">
              {outputLanguage === "hinglish" ? "Hinglish" : "English"}
            </Badge>
          </div>
          <CardDescription>
            Active recall cards grouped by topic with flip, favorite, shuffle &amp; progress.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-2.5">
          {!transcript && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-dashed border-border p-2.5 text-[11px] text-muted-foreground">
              <span>Acquire a transcript first to create flashcards.</span>
              <Button size="sm" variant="outline" onClick={() => setActiveTab("transcript")}>
                Transcript
              </Button>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <select
              aria-label="Flashcard difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as QuizDifficultyFilter)}
              className="rounded-md border border-border bg-background px-2 py-1.5 text-xs text-foreground"
            >
              <option value="mixed">Mixed Difficulty</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>

            {!isSignedIn ? (
              <Button size="sm" variant="outline" className="flex-1" onClick={openSignInPortal}>
                Sign In to Generate
              </Button>
            ) : (
              <Button
                size="sm"
                className="flex-1"
                disabled={isGenerating}
                onClick={() => void handleGenerate(Boolean(flashcardSet))}
              >
                {isGenerating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : flashcardSet ? (
                  <RefreshCw className="h-3.5 w-3.5" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {flashcardSet ? "Regenerate" : "Generate Cards"}
              </Button>
            )}

            {flashcardSet && (
              <>
                <Button
                  size="icon"
                  variant="outline"
                  title="Shuffle flashcards"
                  onClick={handleShuffle}
                >
                  <Shuffle className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant={flashcardSet.isSaved ? "default" : "outline"}
                  title="Save deck"
                  onClick={() => void handleToggleSaveSet()}
                >
                  <Bookmark className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="outline"
                  title="Export flashcards CSV"
                  onClick={() => {
                    if (apiClient && video) {
                      void triggerMaterialExportDownload(apiClient, {
                        videoId: video.videoId,
                        kind: "flashcards",
                        format: "csv",
                        lang: outputLanguage
                      }).catch(() => {});
                    }
                  }}
                >
                  <Download className="h-3.5 w-3.5" />
                </Button>
              </>
            )}
          </div>

          {errorMessage && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-red-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {flashcardSet && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="text-muted-foreground">
                Mastered:{" "}
                <strong className="text-foreground">
                  {knownCount}/{flashcardSet.cards.length}
                </strong>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setFavoritesOnly(!favoritesOnly);
                    setCurrentIdx(0);
                  }}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 ${
                    favoritesOnly
                      ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                      : "border-border text-muted-foreground"
                  }`}
                >
                  <Star className="h-3 w-3" />
                  Favorites
                </button>

                <select
                  aria-label="Filter by topic"
                  value={topicFilter}
                  onChange={(e) => {
                    setTopicFilter(e.target.value);
                    setCurrentIdx(0);
                  }}
                  className="max-w-[140px] rounded border border-border bg-background px-1.5 py-0.5 text-[11px]"
                >
                  <option value="all">All topics</option>
                  {flashcardSet.topics.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-3">
            {activeCard ? (
              <>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setIsFlipped(!isFlipped)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setIsFlipped(!isFlipped);
                    }
                  }}
                  className="cursor-pointer rounded-lg border border-border bg-background/80 p-4 transition-colors hover:border-primary/50"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Badge variant="secondary">{activeCard.topic}</Badge>
                      <Badge variant="outline" className="capitalize">
                        {activeCard.difficulty}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-1">
                      {activeCard.sourceTimestampSeconds !== undefined && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSeek(activeCard.sourceTimestampSeconds ?? 0);
                          }}
                          className="inline-flex items-center gap-1 rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] text-primary"
                        >
                          <Clock className="h-2.5 w-2.5" />
                          {formatSecondsToTimestamp(activeCard.sourceTimestampSeconds)}
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="Favorite card"
                        onClick={(e) => {
                          e.stopPropagation();
                          void updateCardLocallyAndRemotely(activeCard, {
                            isFavorite: !activeCard.isFavorite
                          });
                        }}
                        className="rounded p-1 hover:bg-muted"
                      >
                        <Star
                          className={`h-3.5 w-3.5 ${
                            activeCard.isFavorite
                              ? "fill-amber-400 text-amber-400"
                              : "text-muted-foreground"
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {isFlipped ? "Answer (click to flip)" : "Question (click to reveal)"}
                  </p>
                  <p className="mt-2 min-h-[72px] text-sm font-medium leading-relaxed text-foreground">
                    {isFlipped ? activeCard.answer : activeCard.question}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <Button
                    size="sm"
                    variant={activeCard.status === "unknown" ? "secondary" : "outline"}
                    className="flex-1"
                    onClick={() =>
                      void updateCardLocallyAndRemotely(activeCard, { status: "unknown" })
                    }
                  >
                    <HelpCircle className="h-3.5 w-3.5 text-amber-400" />
                    Needs Review
                  </Button>
                  <Button
                    size="sm"
                    variant={activeCard.status === "known" ? "default" : "outline"}
                    className="flex-1"
                    onClick={() =>
                      void updateCardLocallyAndRemotely(activeCard, { status: "known" })
                    }
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Known
                  </Button>
                </div>

                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={currentIdx === 0}
                    onClick={() => {
                      setCurrentIdx((i) => Math.max(0, i - 1));
                      setIsFlipped(false);
                    }}
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Prev
                  </Button>
                  <span>
                    Card {Math.min(currentIdx + 1, filteredCards.length)} of {filteredCards.length}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={currentIdx >= filteredCards.length - 1}
                    onClick={() => {
                      setCurrentIdx((i) => Math.min(filteredCards.length - 1, i + 1));
                      setIsFlipped(false);
                    }}
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </>
            ) : (
              <p className="py-4 text-center text-xs text-muted-foreground">
                No flashcards match the selected filters.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
