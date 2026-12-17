import {
  SUMMARY_DEPTH_OPTIONS,
  formatSecondsToTimestamp,
  formatSummaryAsMarkdown,
  type ExtensionMessage,
  type SummaryDepth,
  type SummaryDto,
  type YouTubeVideoMetadata
} from "@learntube/shared";
import {
  AlertTriangle,
  Bookmark,
  Check,
  Clock,
  Copy,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { useAuthSession } from "../context/AuthContext";
import { useExtensionStore } from "../store/useExtensionStore";

interface SummaryTabProps {
  video: YouTubeVideoMetadata | null;
}

export function SummaryTab({ video }: SummaryTabProps): React.JSX.Element {
  const { apiClient, isSignedIn, openSignInPortal } = useAuthSession();
  const outputLanguage = useExtensionStore((s) => s.outputLanguage);
  const transcriptsByVideoId = useExtensionStore((s) => s.transcriptsByVideoId);
  const summariesByKey = useExtensionStore((s) => s.summariesByKey);
  const setSummary = useExtensionStore((s) => s.setSummary);
  const setActiveTab = useExtensionStore((s) => s.setActiveTab);
  const setProcessingStatus = useExtensionStore((s) => s.setProcessingStatus);

  const [depth, setDepth] = useState<SummaryDepth>("standard");
  const [isGenerating, setIsGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const transcript = video ? (transcriptsByVideoId[video.videoId] ?? null) : null;
  const summary: SummaryDto | null = video
    ? (summariesByKey[`${video.videoId}:${depth}:${outputLanguage}`] ?? null)
    : null;

  useEffect(() => {
    if (!video || !apiClient || !isSignedIn || summary) {
      return;
    }

    let cancelled = false;
    void apiClient
      .getSummary(video.videoId, depth, outputLanguage)
      .then((fetched) => {
        if (!cancelled) {
          setSummary(video.videoId, depth, outputLanguage, fetched);
        }
      })
      .catch(() => {
        // 404 before summary is generated is expected.
      });

    return () => {
      cancelled = true;
    };
  }, [apiClient, depth, isSignedIn, outputLanguage, setSummary, summary, video]);

  const handleSeek = (seconds: number) => {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) return;
    void chrome.runtime
      .sendMessage({ type: "SEEK_VIDEO", payload: { seconds } } satisfies ExtensionMessage)
      .catch(() => {});
  };

  const handleGenerate = async (forceRegenerate = false) => {
    if (!video) return;
    if (!apiClient || !isSignedIn) {
      setErrorMessage("Sign in via Clerk Sync Host in Settings to generate AI summaries.");
      return;
    }

    setErrorMessage(null);
    setIsGenerating(true);
    setProcessingStatus("processing", `Generating ${depth.replace("_", " ")} summary...`);

    try {
      const generated = await apiClient.generateSummary({
        videoId: video.videoId,
        depth,
        language: outputLanguage,
        forceRegenerate
      });
      setSummary(video.videoId, depth, outputLanguage, generated);
      setProcessingStatus("completed", "Summary generated");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to generate summary";
      setErrorMessage(message);
      setProcessingStatus("error", message);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!summary) return;
    await navigator.clipboard.writeText(formatSummaryAsMarkdown(summary, video?.title));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleToggleSave = async () => {
    if (!summary || !apiClient || !video) return;
    try {
      const updated = await apiClient.toggleSummarySaved(summary.id, !summary.isSaved);
      setSummary(video.videoId, depth, outputLanguage, updated);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to update saved state");
    }
  };

  if (!video) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>AI Summary</CardTitle>
          <CardDescription>Open a YouTube video to generate summaries.</CardDescription>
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
              <Sparkles className="h-4 w-4 text-primary" />
              AI Summary
            </CardTitle>
            <Badge variant="outline">
              {outputLanguage === "hinglish" ? "Hinglish" : "English"}
            </Badge>
          </div>
          <CardDescription>
            Choose depth &amp; structure. Long lectures automatically use hierarchical synthesis.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {SUMMARY_DEPTH_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.description}
                onClick={() => setDepth(opt.id)}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                  depth === opt.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {!transcript && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-dashed border-border p-2.5 text-[11px] text-muted-foreground">
              <span>Acquire a transcript first before summarizing.</span>
              <Button size="sm" variant="outline" onClick={() => setActiveTab("transcript")}>
                Transcript
              </Button>
            </div>
          )}

          {!isSignedIn ? (
            <Button size="sm" variant="outline" className="w-full" onClick={openSignInPortal}>
              Sign In to Generate Summary
            </Button>
          ) : (
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                className="flex-1"
                disabled={isGenerating}
                onClick={() => void handleGenerate(Boolean(summary))}
              >
                {isGenerating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : summary ? (
                  <RefreshCw className="h-3.5 w-3.5" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {summary ? "Regenerate" : "Generate Summary"}
              </Button>

              {summary && (
                <>
                  <Button
                    size="icon"
                    variant="outline"
                    title="Copy summary as Markdown"
                    onClick={() => void handleCopy()}
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </Button>
                  <Button
                    size="icon"
                    variant={summary.isSaved ? "default" : "outline"}
                    title={summary.isSaved ? "Saved" : "Save summary"}
                    onClick={() => void handleToggleSave()}
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                  </Button>
                </>
              )}
            </div>
          )}

          {errorMessage && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-red-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {summary && (
        <div className="space-y-2.5">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle>Overview</CardTitle>
                {summary.hierarchicalUsed && (
                  <Badge variant="secondary" title="Synthesized via hierarchical chunk pipeline">
                    <Layers className="h-3 w-3" />
                    Hierarchical
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs leading-relaxed text-foreground/90">
              <p>{summary.overview}</p>

              {summary.keyTakeaways.length > 0 && (
                <div className="space-y-1.5 border-t border-border pt-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Key Takeaways
                  </p>
                  <ul className="space-y-1">
                    {summary.keyTakeaways.map((point, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>

          {summary.sections.map((section, idx) => (
            <Card key={idx}>
              <CardHeader className="pb-1.5">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-xs">{section.title}</CardTitle>
                  <button
                    type="button"
                    onClick={() => handleSeek(section.startSeconds)}
                    className="inline-flex shrink-0 items-center gap-1 rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-primary hover:bg-primary/25"
                  >
                    <Clock className="h-2.5 w-2.5" />
                    {formatSecondsToTimestamp(section.startSeconds)}
                  </button>
                </div>
              </CardHeader>
              <CardContent className="space-y-1.5 text-xs text-foreground/85">
                <p className="leading-relaxed">{section.summary}</p>
                {section.bulletPoints.length > 0 && (
                  <ul className="space-y-1 pt-1 text-[11px] text-muted-foreground">
                    {section.bulletPoints.map((b, bIdx) => (
                      <li key={bIdx} className="flex items-start gap-1.5">
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-muted-foreground" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
