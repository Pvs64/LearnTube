import {
  formatSecondsToTimestamp,
  type ExtensionMessage,
  type QuizAttemptDto,
  type QuizDifficultyFilter,
  type QuizDto,
  type YouTubeVideoMetadata
} from "@learntube/shared";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Download,
  HelpCircle,
  Loader2,
  RefreshCw,
  Sparkles,
  XCircle
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { triggerMaterialExportDownload } from "../../lib/downloadExport";
import { useAuthSession } from "../context/AuthContext";
import { useExtensionStore } from "../store/useExtensionStore";

interface QuizTabProps {
  video: YouTubeVideoMetadata | null;
}

export function QuizTab({ video }: QuizTabProps): React.JSX.Element {
  const { apiClient, isSignedIn, openSignInPortal } = useAuthSession();
  const outputLanguage = useExtensionStore((s) => s.outputLanguage);
  const transcriptsByVideoId = useExtensionStore((s) => s.transcriptsByVideoId);
  const quizzesByKey = useExtensionStore((s) => s.quizzesByKey);
  const quizAttemptsByVideoId = useExtensionStore((s) => s.quizAttemptsByVideoId);
  const setQuiz = useExtensionStore((s) => s.setQuiz);
  const setQuizAttemptsForVideo = useExtensionStore((s) => s.setQuizAttemptsForVideo);
  const setActiveTab = useExtensionStore((s) => s.setActiveTab);
  const setProcessingStatus = useExtensionStore((s) => s.setProcessingStatus);

  const [questionCount, setQuestionCount] = useState(5);
  const [difficulty, setDifficulty] = useState<QuizDifficultyFilter>("mixed");
  const [topicFilter, setTopicFilter] = useState("");
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [latestAttempt, setLatestAttempt] = useState<QuizAttemptDto | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const transcript = video ? (transcriptsByVideoId[video.videoId] ?? null) : null;
  const quiz: QuizDto | null = video
    ? (quizzesByKey[`${video.videoId}:${outputLanguage}`] ?? null)
    : null;
  const attempts = video ? (quizAttemptsByVideoId[video.videoId] ?? []) : [];

  useEffect(() => {
    setSelectedAnswers({});
    setLatestAttempt(null);
    setErrorMessage(null);
  }, [video?.videoId, outputLanguage]);

  useEffect(() => {
    if (!video || !apiClient || !isSignedIn) return;
    let cancelled = false;

    if (!quiz) {
      void apiClient
        .getQuiz(video.videoId, outputLanguage)
        .then((fetched) => {
          if (!cancelled) setQuiz(video.videoId, outputLanguage, fetched);
        })
        .catch(() => {});
    }

    void apiClient
      .listQuizAttempts(video.videoId)
      .then((list) => {
        if (!cancelled) setQuizAttemptsForVideo(video.videoId, list);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [apiClient, isSignedIn, outputLanguage, quiz, setQuiz, setQuizAttemptsForVideo, video]);

  const handleSeek = (seconds: number) => {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) return;
    void chrome.runtime
      .sendMessage({ type: "SEEK_VIDEO", payload: { seconds } } satisfies ExtensionMessage)
      .catch(() => {});
  };

  const handleGenerate = async (forceRegenerate = false) => {
    if (!video) return;
    if (!apiClient || !isSignedIn) {
      setErrorMessage("Sign in via Clerk Sync Host in Settings to generate quizzes.");
      return;
    }

    setErrorMessage(null);
    setIsGenerating(true);
    setProcessingStatus("processing", "Generating MCQ practice quiz...");

    try {
      const generated = await apiClient.generateQuiz({
        videoId: video.videoId,
        language: outputLanguage,
        questionCount,
        difficulty,
        ...(topicFilter.trim() ? { topicFilter: topicFilter.trim() } : {}),
        forceRegenerate
      });
      setQuiz(video.videoId, outputLanguage, generated);
      setSelectedAnswers({});
      setLatestAttempt(null);
      setProcessingStatus("completed", "Practice quiz ready");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to generate quiz";
      setErrorMessage(message);
      setProcessingStatus("error", message);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSubmit = async () => {
    if (!quiz || !apiClient || !video) return;
    const answers = quiz.questions.map((q) => ({
      questionIndex: q.index,
      selectedOptionIndex: selectedAnswers[q.index] ?? 0
    }));

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const attempt = await apiClient.submitQuiz(quiz.id, { answers });
      setLatestAttempt(attempt);
      setQuizAttemptsForVideo(video.videoId, [attempt, ...attempts]);
      setProcessingStatus("completed", `Quiz scored: ${attempt.score}/${attempt.totalQuestions}`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to submit quiz");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!video) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Practice Quiz</CardTitle>
          <CardDescription>Open a YouTube video to generate MCQ quizzes.</CardDescription>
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
              <HelpCircle className="h-4 w-4 text-primary" />
              MCQ Practice Quiz
            </CardTitle>
            <Badge variant="outline">
              {outputLanguage === "hinglish" ? "Hinglish" : "English"}
            </Badge>
          </div>
          <CardDescription>
            Test comprehension with explanations, scoring, history &amp; weak-topic detection.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-2.5">
          {!transcript && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-dashed border-border p-2.5 text-[11px] text-muted-foreground">
              <span>Acquire a transcript first to generate a quiz.</span>
              <Button size="sm" variant="outline" onClick={() => setActiveTab("transcript")}>
                Transcript
              </Button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <select
              aria-label="Question count"
              value={questionCount}
              onChange={(e) => setQuestionCount(Number(e.target.value))}
              className="rounded-md border border-border bg-background px-2 py-1.5 text-xs"
            >
              <option value={5}>5 Questions</option>
              <option value={10}>10 Questions</option>
              <option value={15}>15 Questions</option>
            </select>

            <select
              aria-label="Quiz difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as QuizDifficultyFilter)}
              className="rounded-md border border-border bg-background px-2 py-1.5 text-xs"
            >
              <option value="mixed">Mixed Difficulty</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>

          <input
            type="text"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            placeholder="Optional topic focus (e.g. 3NF, Recursion)..."
            className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs placeholder:text-muted-foreground"
          />

          {!isSignedIn ? (
            <Button size="sm" variant="outline" className="w-full" onClick={openSignInPortal}>
              Sign In to Generate Quiz
            </Button>
          ) : (
            <Button
              size="sm"
              className="w-full"
              disabled={isGenerating}
              onClick={() => void handleGenerate(Boolean(quiz))}
            >
              {isGenerating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : quiz ? (
                <RefreshCw className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {quiz ? "Generate New Quiz" : "Generate Quiz"}
            </Button>
          )}

          {quiz && apiClient && isSignedIn && (
            <Button
              size="sm"
              variant="outline"
              className="w-full"
              onClick={() =>
                void triggerMaterialExportDownload(apiClient, {
                  videoId: video.videoId,
                  kind: "quiz",
                  format: "md",
                  lang: outputLanguage
                }).catch(() => {})
              }
            >
              <Download className="h-3.5 w-3.5" />
              Export Quiz (Markdown)
            </Button>
          )}

          {errorMessage && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-red-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {latestAttempt && (
        <Card className="border-primary/40">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-1.5">
                <Award className="h-4 w-4 text-primary" />
                Quiz Result
              </CardTitle>
              <Badge variant={latestAttempt.accuracyPercent >= 70 ? "success" : "warning"}>
                {latestAttempt.score}/{latestAttempt.totalQuestions} ({latestAttempt.accuracyPercent}%)
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {latestAttempt.weakTopics.length > 0 ? (
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-amber-300">
                  Weak Topics to Review:
                </p>
                <div className="flex flex-wrap gap-1">
                  {latestAttempt.weakTopics.map((topic) => (
                    <Badge key={topic} variant="warning">
                      {topic}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-emerald-300">Great job! No weak topics detected in this attempt.</p>
            )}
          </CardContent>
        </Card>
      )}

      {quiz && (
        <div className="space-y-2.5">
          {quiz.questions.map((q) => {
            const result = latestAttempt?.results.find((r) => r.questionIndex === q.index);
            return (
              <Card key={q.index}>
                <CardHeader className="pb-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Badge variant="secondary">Q{q.index + 1}</Badge>
                      <Badge variant="outline">{q.topic}</Badge>
                    </div>
                    {q.sourceTimestampSeconds !== undefined && (
                      <button
                        type="button"
                        onClick={() => handleSeek(q.sourceTimestampSeconds ?? 0)}
                        className="inline-flex items-center gap-1 rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] text-primary"
                      >
                        <Clock className="h-2.5 w-2.5" />
                        {formatSecondsToTimestamp(q.sourceTimestampSeconds)}
                      </button>
                    )}
                  </div>
                  <p className="pt-1 text-xs font-medium leading-snug text-foreground">
                    {q.question}
                  </p>
                </CardHeader>
                <CardContent className="space-y-1.5 text-xs">
                  {q.options.map((opt, optIdx) => {
                    const selected = selectedAnswers[q.index] === optIdx;
                    const isCorrectOpt = result && optIdx === result.correctOptionIndex;
                    const isWrongSelected =
                      result && selected && !result.isCorrect;

                    return (
                      <button
                        key={optIdx}
                        type="button"
                        disabled={Boolean(latestAttempt)}
                        onClick={() =>
                          setSelectedAnswers((prev) => ({ ...prev, [q.index]: optIdx }))
                        }
                        className={`flex w-full items-center justify-between rounded-md border px-2.5 py-2 text-left transition-colors ${
                          isCorrectOpt
                            ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                            : isWrongSelected
                              ? "border-destructive/60 bg-destructive/15 text-red-200"
                              : selected
                                ? "border-primary bg-primary/15 text-foreground"
                                : "border-border bg-background/50 text-foreground/85 hover:bg-muted/50"
                        }`}
                      >
                        <span>{opt}</span>
                        {isCorrectOpt && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
                        {isWrongSelected && <XCircle className="h-3.5 w-3.5 shrink-0 text-red-400" />}
                      </button>
                    );
                  })}

                  {result && (
                    <div className="mt-2 rounded border border-border bg-muted/40 p-2 text-[11px] text-muted-foreground">
                      <strong className="text-foreground">Explanation:</strong> {result.explanation}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}

          {!latestAttempt && (
            <Button
              size="sm"
              className="w-full"
              disabled={isSubmitting || Object.keys(selectedAnswers).length < quiz.questions.length}
              onClick={() => void handleSubmit()}
            >
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Submit Quiz ({Object.keys(selectedAnswers).length}/{quiz.questions.length} answered)
            </Button>
          )}
        </div>
      )}

      {attempts.length > 0 && (
        <Card>
          <CardHeader className="pb-1.5">
            <CardTitle>Quiz History</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 text-[11px]">
            {attempts.slice(0, 5).map((att) => (
              <div
                key={att.id}
                className="flex items-center justify-between rounded border border-border/60 bg-background/50 px-2.5 py-1.5"
              >
                <span className="text-muted-foreground">
                  {new Date(att.submittedAt).toLocaleDateString()}
                </span>
                <span className="font-medium text-foreground">
                  {att.score}/{att.totalQuestions} ({att.accuracyPercent}%)
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
