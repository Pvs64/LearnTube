import {
  buildTopicAwareChunks,
  detectTranscriptLanguageHint,
  formatSecondsToTimestamp,
  parseTranscriptByFormat,
  searchTranscriptSegments,
  segmentIntoParagraphs,
  type ExtensionMessage,
  type ProcessingJobDto,
  type TranscriptDto,
  type TranscriptTextFormat,
  type TranslateSelectionResultDto,
  type TranslationDto,
  type YouTubeVideoMetadata
} from "@learntube/shared";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileAudio,
  FileText,
  Globe,
  Languages,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  Upload
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { triggerMaterialExportDownload } from "../../lib/downloadExport";
import { useAuthSession } from "../context/AuthContext";
import { useExtensionStore } from "../store/useExtensionStore";

interface TranscriptTabProps {
  video: YouTubeVideoMetadata | null;
}

type AcquisitionRoute = "upload" | "licensed";
type TranscriptViewMode = "segments" | "paragraphs" | "translated" | "chunks";

function detectFormatFromFileName(fileName: string): TranscriptTextFormat {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".srt")) return "srt";
  if (lower.endsWith(".vtt")) return "vtt";
  return "plain";
}

export function TranscriptTab({ video }: TranscriptTabProps): React.JSX.Element {
  const { apiClient, isSignedIn, openSignInPortal } = useAuthSession();
  const outputLanguage = useExtensionStore((s) => s.outputLanguage);
  const transcriptsByVideoId = useExtensionStore((s) => s.transcriptsByVideoId);
  const translationsByKey = useExtensionStore((s) => s.translationsByKey);
  const activeJob = useExtensionStore((s) => s.activeJob);
  const setTranscriptForVideo = useExtensionStore((s) => s.setTranscriptForVideo);
  const setTranslation = useExtensionStore((s) => s.setTranslation);
  const setActiveJob = useExtensionStore((s) => s.setActiveJob);
  const setProcessingStatus = useExtensionStore((s) => s.setProcessingStatus);

  const [route, setRoute] = useState<AcquisitionRoute>("upload");
  const [viewMode, setViewMode] = useState<TranscriptViewMode>("segments");
  const [format, setFormat] = useState<TranscriptTextFormat>("plain");
  const [textContent, setTextContent] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [selectedAudioFile, setSelectedAudioFile] = useState<File | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [selectionResult, setSelectionResult] = useState<TranslateSelectionResultDto | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const transcript: TranscriptDto | null = video
    ? (transcriptsByVideoId[video.videoId] ?? null)
    : null;

  const activeTranslation: TranslationDto | null = video
    ? (translationsByKey[`${video.videoId}:${outputLanguage}`] ?? null)
    : null;

  // Load existing saved transcript from backend when signed in and video changes.
  useEffect(() => {
    if (!video || !apiClient || !isSignedIn || transcript) {
      return;
    }

    let cancelled = false;
    void apiClient
      .getTranscript(video.videoId)
      .then((fetched) => {
        if (!cancelled) {
          setTranscriptForVideo(video.videoId, fetched);
        }
      })
      .catch(() => {
        // 404 when no transcript exists yet is expected.
      });

    return () => {
      cancelled = true;
    };
  }, [apiClient, isSignedIn, setTranscriptForVideo, transcript, video]);

  // Load cached translation when viewing Translated mode or switching language.
  useEffect(() => {
    if (!video || !transcript || !apiClient || !isSignedIn || activeTranslation) {
      return;
    }

    let cancelled = false;
    void apiClient
      .getTranslation(video.videoId, outputLanguage)
      .then((fetched) => {
        if (!cancelled) {
          setTranslation(video.videoId, outputLanguage, fetched);
        }
      })
      .catch(() => {
        // 404 before translation is generated is expected.
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeTranslation,
    apiClient,
    isSignedIn,
    outputLanguage,
    setTranslation,
    transcript,
    video
  ]);

  // Poll active audio transcription job until completed or failed.
  useEffect(() => {
    if (!activeJob || !apiClient || !video) return;
    if (activeJob.status === "completed" || activeJob.status === "failed") return;

    const timer = window.setInterval(() => {
      void apiClient
        .getProcessingJob(activeJob.jobId)
        .then(async (updated: ProcessingJobDto) => {
          setActiveJob(updated);
          if (updated.status === "completed") {
            setProcessingStatus("completed", "Transcript ready");
            const fetched = await apiClient.getTranscript(video.videoId);
            setTranscriptForVideo(video.videoId, fetched);
          } else if (updated.status === "failed") {
            setProcessingStatus("error", updated.error ?? "Transcription failed");
          } else {
            setProcessingStatus(
              "processing",
              `Transcribing audio (${updated.progressPercent ?? 0}%)...`
            );
          }
        })
        .catch(() => {});
    }, 2500);

    return () => window.clearInterval(timer);
  }, [activeJob, apiClient, setActiveJob, setProcessingStatus, setTranscriptForVideo, video]);

  const searchMatches = useMemo(() => {
    if (!transcript || !searchQuery.trim()) return [];
    return searchTranscriptSegments(transcript.segments, searchQuery);
  }, [searchQuery, transcript]);

  const matchedIndexSet = useMemo(
    () => new Set(searchMatches.map((m) => m.segmentIndex)),
    [searchMatches]
  );

  const handleSeek = (seconds: number) => {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
      return;
    }
    void chrome.runtime
      .sendMessage({
        type: "SEEK_VIDEO",
        payload: { seconds }
      } satisfies ExtensionMessage)
      .catch(() => {});
  };

  const handleTextFilePick = async (file: File | undefined) => {
    if (!file) return;
    const detected = detectFormatFromFileName(file.name);
    setFormat(detected);
    const content = await file.text();
    setTextContent(content);
    setSelectedAudioFile(null);
  };

  const handleSubmitText = async () => {
    if (!video) return;
    if (!authorized) {
      setErrorMessage("Please confirm you have authorization to process this transcript.");
      return;
    }
    if (textContent.trim().length < 10) {
      setErrorMessage("Transcript text must be at least 10 characters.");
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);
    setProcessingStatus("processing", "Processing transcript...");

    try {
      if (apiClient && isSignedIn) {
        const saved = await apiClient.uploadTextTranscript({
          videoId: video.videoId,
          title: video.title,
          url: video.url,
          format,
          content: textContent,
          authorized: true
        });
        setTranscriptForVideo(video.videoId, saved);
      } else {
        const segments = parseTranscriptByFormat(textContent, format);
        if (segments.length === 0) {
          throw new Error("Could not parse transcript segments from the provided text.");
        }
        const paragraphs = segmentIntoParagraphs(segments);
        const chunks = buildTopicAwareChunks(paragraphs);
        const originalText = segments.map((s) => s.text).join(" ");
        const now = new Date().toISOString();

        setTranscriptForVideo(video.videoId, {
          id: `local_${video.videoId}`,
          videoId: video.videoId,
          videoRef: `local_${video.videoId}`,
          source: "upload_text",
          language: detectTranscriptLanguageHint(originalText),
          originalText,
          normalizedText: paragraphs.map((p) => p.text).join("\n\n"),
          segments,
          paragraphs,
          chunks: chunks.map((c, idx) => ({ ...c, id: `local_chunk_${idx}` })),
          rawAudioDeleted: true,
          createdAt: now,
          updatedAt: now
        });
      }
      setProcessingStatus("completed", "Transcript processed");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to process transcript";
      setErrorMessage(message);
      setProcessingStatus("error", message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitAudio = async () => {
    if (!video || !selectedAudioFile) return;
    if (!authorized) {
      setErrorMessage("Please confirm you have authorization to process this audio file.");
      return;
    }
    if (!apiClient || !isSignedIn) {
      setErrorMessage("Sign in via Clerk Sync Host in Settings to transcribe audio files.");
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);
    setProcessingStatus("processing", "Uploading authorized audio...");

    try {
      const { job } = await apiClient.uploadAudioTranscript({
        file: selectedAudioFile,
        fileName: selectedAudioFile.name,
        videoId: video.videoId,
        title: video.title,
        authorized: true
      });
      setActiveJob(job);
      setProcessingStatus("processing", "Audio queued for transcription...");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to upload audio";
      setErrorMessage(message);
      setProcessingStatus("error", message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFetchLicensed = async () => {
    if (!video) return;
    if (!apiClient || !isSignedIn) {
      setErrorMessage("Sign in via Clerk Sync Host in Settings to fetch licensed transcripts.");
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);
    setProcessingStatus("processing", "Fetching licensed transcript...");

    try {
      const fetched = await apiClient.fetchLicensedTranscript({
        videoId: video.videoId,
        url: video.url,
        title: video.title
      });
      setTranscriptForVideo(video.videoId, fetched);
      setProcessingStatus("completed", "Licensed transcript loaded");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Licensed transcript unavailable";
      setErrorMessage(message);
      setProcessingStatus("error", message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTranslateTranscript = async (forceRegenerate = false) => {
    if (!video || !transcript) return;
    if (!apiClient || !isSignedIn) {
      setErrorMessage("Sign in via Clerk Sync Host in Settings to translate transcripts.");
      return;
    }

    setErrorMessage(null);
    setIsTranslating(true);
    setProcessingStatus(
      "processing",
      `Translating transcript to ${outputLanguage === "hinglish" ? "Hinglish" : "English"}...`
    );

    try {
      const translated = await apiClient.translateTranscript({
        videoId: video.videoId,
        targetLanguage: outputLanguage,
        forceRegenerate
      });
      setTranslation(video.videoId, outputLanguage, translated);
      setProcessingStatus("completed", "Translation ready");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Translation failed";
      setErrorMessage(message);
      setProcessingStatus("error", message);
    } finally {
      setIsTranslating(false);
    }
  };

  const handleTranslateSelectedText = async () => {
    if (!video) return;
    const selected = window.getSelection()?.toString().trim() ?? "";
    if (!selected) {
      setErrorMessage("Highlight any sentence in the transcript first, then click Translate Selection.");
      return;
    }
    if (!apiClient || !isSignedIn) {
      setErrorMessage("Sign in via Clerk Sync Host in Settings to translate selected text.");
      return;
    }

    setErrorMessage(null);
    setIsTranslating(true);
    try {
      const result = await apiClient.translateSelection({
        videoId: video.videoId,
        text: selected,
        targetLanguage: outputLanguage,
        contextHint: video.title
      });
      setSelectionResult(result);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Selection translation failed");
    } finally {
      setIsTranslating(false);
    }
  };

  const handleRetryJob = async () => {
    if (!apiClient || !activeJob) return;
    setErrorMessage(null);
    try {
      const retried = await apiClient.retryProcessingJob(activeJob.jobId);
      setActiveJob(retried);
      setProcessingStatus("processing", "Retrying transcription job...");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to retry job");
    }
  };

  if (!video) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Transcript Engine</CardTitle>
          <CardDescription>
            Open a YouTube video first to upload an authorized transcript/audio or fetch from a
            licensed provider.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {!transcript && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Acquire Transcript</CardTitle>
              <Badge variant="outline">Routes A &amp; B</Badge>
            </div>
            <CardDescription>
              Process only authorized uploads or licensed third-party transcripts.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-1.5 rounded-md border border-border bg-muted/40 p-1">
              <button
                type="button"
                onClick={() => setRoute("upload")}
                className={`flex items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs font-medium transition-colors ${
                  route === "upload"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                Upload Content
              </button>
              <button
                type="button"
                onClick={() => setRoute("licensed")}
                className={`flex items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs font-medium transition-colors ${
                  route === "licensed"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                Licensed Provider
              </button>
            </div>

            {route === "upload" ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-2 text-xs font-medium hover:bg-muted">
                    <FileText className="h-3.5 w-3.5 text-primary" />
                    <span>.TXT / .SRT / .VTT</span>
                    <input
                      type="file"
                      accept=".txt,.srt,.vtt,text/plain"
                      className="hidden"
                      onChange={(e) => void handleTextFilePick(e.target.files?.[0])}
                    />
                  </label>
                  <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-2 text-xs font-medium hover:bg-muted">
                    <FileAudio className="h-3.5 w-3.5 text-primary" />
                    <span>Audio File</span>
                    <input
                      type="file"
                      accept="audio/*,video/mp4,video/webm"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        setSelectedAudioFile(file);
                      }}
                    />
                  </label>
                </div>

                {selectedAudioFile ? (
                  <div className="flex items-center justify-between rounded-md border border-primary/40 bg-primary/10 px-2.5 py-2 text-xs">
                    <span className="truncate font-medium">{selectedAudioFile.name}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedAudioFile(null)}
                      className="text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      Clear
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-muted-foreground">
                        Paste transcript or captions
                      </span>
                      <select
                        value={format}
                        onChange={(e) => setFormat(e.target.value as TranscriptTextFormat)}
                        className="rounded border border-border bg-muted px-2 py-1 text-[11px] text-foreground"
                      >
                        <option value="plain">Plain / [MM:SS]</option>
                        <option value="srt">SRT Subtitles</option>
                        <option value="vtt">WebVTT (.vtt)</option>
                      </select>
                    </div>
                    <textarea
                      value={textContent}
                      onChange={(e) => setTextContent(e.target.value)}
                      rows={5}
                      placeholder="Paste transcript text, [00:15] timestamped lines, or SRT/VTT captions..."
                      className="w-full rounded-md border border-border bg-background p-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </>
                )}

                <label className="flex items-start gap-2 text-[11px] text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={authorized}
                    onChange={(e) => setAuthorized(e.target.checked)}
                    className="mt-0.5 rounded border-border"
                  />
                  <span>
                    I confirm I own or have authorization to process this audio/transcript. Raw
                    audio is deleted by default after processing.
                  </span>
                </label>

                <Button
                  size="sm"
                  className="w-full"
                  disabled={isSubmitting}
                  onClick={() =>
                    void (selectedAudioFile ? handleSubmitAudio() : handleSubmitText())
                  }
                >
                  {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {selectedAudioFile ? "Transcribe Authorized Audio" : "Process Transcript"}
                </Button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className="text-xs text-muted-foreground">
                  Fetch and normalize the transcript for{" "}
                  <span className="font-medium text-foreground">{video.title}</span> using the
                  configured licensed transcript provider.
                </p>
                {!isSignedIn && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={openSignInPortal}
                  >
                    Sign In to Fetch Licensed Transcript
                  </Button>
                )}
                <Button
                  size="sm"
                  className="w-full"
                  disabled={isSubmitting || !isSignedIn}
                  onClick={() => void handleFetchLicensed()}
                >
                  {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Fetch Licensed Transcript
                </Button>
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
      )}

      {activeJob && activeJob.status !== "completed" && (
        <Card>
          <CardContent className="flex items-center justify-between gap-2 p-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {activeJob.status === "failed" ? (
                <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
              ) : (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
              )}
              <div className="min-w-0">
                <p className="font-medium capitalize">Audio Job: {activeJob.status}</p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {activeJob.error ?? `Progress: ${activeJob.progressPercent ?? 0}%`}
                </p>
              </div>
            </div>
            {activeJob.status === "failed" && (
              <Button size="sm" variant="outline" onClick={() => void handleRetryJob()}>
                <RotateCcw className="h-3.5 w-3.5" />
                Retry
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {transcript && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Transcript</CardTitle>
              <div className="flex items-center gap-1">
                <Badge variant="secondary">{transcript.language.toUpperCase()}</Badge>
                <Badge variant="outline">{transcript.chunks.length} chunks</Badge>
                {transcript.rawAudioDeleted && (
                  <Badge variant="success" title="Raw audio deleted by retention policy">
                    <CheckCircle2 className="h-3 w-3" />
                    Clean
                  </Badge>
                )}
              </div>
            </div>

            <div className="mt-2 flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search transcript..."
                  className="w-full rounded-md border border-border bg-background py-1.5 pl-7 pr-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <button
                type="button"
                title="Translate highlighted text in selected language"
                onClick={() => void handleTranslateSelectedText()}
                className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Languages className="h-3.5 w-3.5" />
                Selection
              </button>
              {apiClient && isSignedIn && (
                <button
                  type="button"
                  title="Export transcript as SRT"
                  onClick={() =>
                    void triggerMaterialExportDownload(apiClient, {
                      videoId: video.videoId,
                      kind: "transcript",
                      format: "srt",
                      lang: outputLanguage
                    }).catch(() => {})
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <Download className="h-3.5 w-3.5" />
                  SRT
                </button>
              )}
              <button
                type="button"
                onClick={() => setTranscriptForVideo(video.videoId, null)}
                className="rounded-md border border-border px-2 py-1.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                Replace
              </button>
            </div>

            <div className="mt-2 grid grid-cols-4 gap-1 rounded-md border border-border bg-muted/40 p-0.5 text-[11px]">
              {(
                [
                  { id: "segments", label: "Original" },
                  { id: "paragraphs", label: "Normalized" },
                  {
                    id: "translated",
                    label: outputLanguage === "hinglish" ? "Hinglish" : "English"
                  },
                  { id: "chunks", label: "Chunks" }
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setViewMode(mode.id)}
                  className={`rounded py-1 transition-colors ${
                    viewMode === mode.id
                      ? "bg-primary text-primary-foreground font-medium"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </CardHeader>

          <CardContent className="max-h-[420px] space-y-2 overflow-y-auto pt-1">
            {errorMessage && (
              <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-red-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {selectionResult && (
              <div className="space-y-1 rounded-md border border-primary/40 bg-primary/10 p-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-primary">
                    Selected Text ({selectionResult.targetLanguage})
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectionResult(null)}
                    className="text-[10px] text-muted-foreground hover:text-foreground"
                  >
                    Dismiss
                  </button>
                </div>
                <p className="text-foreground">{selectionResult.translatedText}</p>
              </div>
            )}

            {searchQuery.trim() && viewMode === "segments" && (
              <p className="text-[11px] text-muted-foreground">
                {searchMatches.length} match{searchMatches.length === 1 ? "" : "es"} found
              </p>
            )}

            {viewMode === "segments" &&
              transcript.segments
                .filter((seg) => !searchQuery.trim() || matchedIndexSet.has(seg.index))
                .map((seg) => (
                  <div
                    key={seg.index}
                    className="group flex items-start gap-2 rounded-md border border-border/60 bg-background/60 p-2 text-xs hover:border-primary/40"
                  >
                    <button
                      type="button"
                      onClick={() => handleSeek(seg.startSeconds)}
                      title="Jump to timestamp in YouTube video"
                      className="inline-flex shrink-0 items-center gap-1 rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-primary hover:bg-primary/25"
                    >
                      <Clock className="h-2.5 w-2.5" />
                      {formatSecondsToTimestamp(seg.startSeconds)}
                    </button>
                    <p className="leading-relaxed text-foreground/90">{seg.text}</p>
                  </div>
                ))}

            {viewMode === "paragraphs" &&
              transcript.paragraphs.map((para) => (
                <div
                  key={para.index}
                  className="space-y-1 rounded-md border border-border/60 bg-background/60 p-2.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => handleSeek(para.startSeconds)}
                    className="inline-flex items-center gap-1 rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-primary hover:bg-primary/25"
                  >
                    <Clock className="h-2.5 w-2.5" />
                    {formatSecondsToTimestamp(para.startSeconds)} –{" "}
                    {formatSecondsToTimestamp(para.endSeconds)}
                  </button>
                  <p className="leading-relaxed text-foreground/90">{para.text}</p>
                </div>
              ))}

            {viewMode === "translated" && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-muted-foreground">
                    Output:{" "}
                    <strong className="text-foreground">
                      {outputLanguage === "hinglish" ? "Hinglish (Roman)" : "English"}
                    </strong>
                  </span>
                  <Button
                    size="sm"
                    variant={activeTranslation ? "outline" : "default"}
                    disabled={isTranslating}
                    onClick={() => void handleTranslateTranscript(Boolean(activeTranslation))}
                  >
                    {isTranslating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    {activeTranslation ? "Regenerate" : "Translate Transcript"}
                  </Button>
                </div>

                {activeTranslation ? (
                  <>
                    {activeTranslation.preservedTerms.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {activeTranslation.preservedTerms.slice(0, 8).map((term) => (
                          <Badge key={term} variant="outline" className="text-[10px]">
                            {term}
                          </Badge>
                        ))}
                      </div>
                    )}

                    {activeTranslation.paragraphs.map((para) => (
                      <div
                        key={para.index}
                        className="space-y-1 rounded-md border border-border/60 bg-background/60 p-2.5 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => handleSeek(para.startSeconds)}
                          className="inline-flex items-center gap-1 rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-primary hover:bg-primary/25"
                        >
                          <Clock className="h-2.5 w-2.5" />
                          {formatSecondsToTimestamp(para.startSeconds)} –{" "}
                          {formatSecondsToTimestamp(para.endSeconds)}
                        </button>
                        <p className="leading-relaxed text-foreground/95">
                          {para.translatedText}
                        </p>
                      </div>
                    ))}
                  </>
                ) : (
                  <p className="rounded-md border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
                    Click &ldquo;Translate Transcript&rdquo; to generate timestamp-aligned{" "}
                    {outputLanguage === "hinglish" ? "Hinglish" : "English"} paragraphs while
                    preserving technical terms.
                  </p>
                )}
              </div>
            )}

            {viewMode === "chunks" &&
              transcript.chunks.map((chunk) => (
                <div
                  key={chunk.id}
                  className="space-y-1.5 rounded-md border border-border/60 bg-background/60 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleSeek(chunk.startSeconds)}
                      className="inline-flex items-center gap-1 rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-primary hover:bg-primary/25"
                    >
                      <Clock className="h-2.5 w-2.5" />
                      {formatSecondsToTimestamp(chunk.startSeconds)}
                    </button>
                    <span className="text-[10px] text-muted-foreground">
                      ~{chunk.tokenEstimate} tokens
                    </span>
                  </div>
                  {chunk.topicHint && (
                    <p className="text-[11px] font-semibold text-primary/90">
                      {chunk.topicHint}
                    </p>
                  )}
                  <p className="leading-relaxed text-foreground/85">{chunk.text}</p>
                </div>
              ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
