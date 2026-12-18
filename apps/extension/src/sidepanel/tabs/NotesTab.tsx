import {
  formatNotesAsMarkdown,
  formatSecondsToTimestamp,
  type ExtensionMessage,
  type NotesDto,
  type YouTubeVideoMetadata
} from "@learntube/shared";
import {
  AlertTriangle,
  Bookmark,
  BookOpen,
  Check,
  Clock,
  Copy,
  Download,
  Edit3,
  Loader2,
  RefreshCw,
  Save,
  Sparkles
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { triggerMaterialExportDownload } from "../../lib/downloadExport";
import { useAuthSession } from "../context/AuthContext";
import { useExtensionStore } from "../store/useExtensionStore";

interface NotesTabProps {
  video: YouTubeVideoMetadata | null;
}

export function NotesTab({ video }: NotesTabProps): React.JSX.Element {
  const { apiClient, isSignedIn, openSignInPortal } = useAuthSession();
  const outputLanguage = useExtensionStore((s) => s.outputLanguage);
  const transcriptsByVideoId = useExtensionStore((s) => s.transcriptsByVideoId);
  const notesByKey = useExtensionStore((s) => s.notesByKey);
  const setNotes = useExtensionStore((s) => s.setNotes);
  const setActiveTab = useExtensionStore((s) => s.setActiveTab);
  const setProcessingStatus = useExtensionStore((s) => s.setProcessingStatus);

  const [selectedChunks, setSelectedChunks] = useState<number[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [markdownDraft, setMarkdownDraft] = useState("");
  const [copied, setCopied] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const transcript = video ? (transcriptsByVideoId[video.videoId] ?? null) : null;
  const notes: NotesDto | null = video
    ? (notesByKey[`${video.videoId}:${outputLanguage}`] ?? null)
    : null;

  useEffect(() => {
    setSelectedChunks([]);
    setIsEditing(false);
  }, [video?.videoId]);

  useEffect(() => {
    if (!video || !apiClient || !isSignedIn || notes) {
      return;
    }

    let cancelled = false;
    void apiClient
      .getNotes(video.videoId, outputLanguage)
      .then((fetched) => {
        if (!cancelled) {
          setNotes(video.videoId, outputLanguage, fetched);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [apiClient, isSignedIn, notes, outputLanguage, setNotes, video]);

  const handleSeek = (seconds: number) => {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) return;
    void chrome.runtime
      .sendMessage({ type: "SEEK_VIDEO", payload: { seconds } } satisfies ExtensionMessage)
      .catch(() => {});
  };

  const toggleChunkSelection = (chunkIndex: number) => {
    setSelectedChunks((prev) =>
      prev.includes(chunkIndex) ? prev.filter((i) => i !== chunkIndex) : [...prev, chunkIndex]
    );
  };

  const handleGenerate = async (forceRegenerate = false) => {
    if (!video) return;
    if (!apiClient || !isSignedIn) {
      setErrorMessage("Sign in via Clerk Sync Host in Settings to generate AI notes.");
      return;
    }

    setErrorMessage(null);
    setIsGenerating(true);
    setProcessingStatus("processing", "Generating structured study notes...");

    try {
      const generated = await apiClient.generateNotes({
        videoId: video.videoId,
        language: outputLanguage,
        ...(selectedChunks.length > 0 ? { selectedChunkIndices: selectedChunks } : {}),
        focusExamOriented: true,
        forceRegenerate
      });
      setNotes(video.videoId, outputLanguage, generated);
      setIsEditing(false);
      setProcessingStatus("completed", "Study notes generated");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to generate notes";
      setErrorMessage(message);
      setProcessingStatus("error", message);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!notes) return;
    await navigator.clipboard.writeText(formatNotesAsMarkdown(notes, video?.title));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleToggleSave = async () => {
    if (!notes || !apiClient || !video) return;
    try {
      const updated = await apiClient.updateNotes(video.videoId, outputLanguage, {
        isSaved: !notes.isSaved
      });
      setNotes(video.videoId, outputLanguage, updated);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to save notes");
    }
  };

  const handleStartEdit = () => {
    if (!notes) return;
    setMarkdownDraft(formatNotesAsMarkdown(notes, video?.title));
    setIsEditing(true);
  };

  const handleSaveEdits = async () => {
    if (!notes || !apiClient || !video) return;
    try {
      const updated = await apiClient.updateNotes(video.videoId, outputLanguage, {
        customMarkdown: markdownDraft,
        isSaved: true
      });
      setNotes(video.videoId, outputLanguage, updated);
      setIsEditing(false);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to save edited notes");
    }
  };

  if (!video) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Structured Notes</CardTitle>
          <CardDescription>Open a YouTube video to generate study notes.</CardDescription>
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
              <BookOpen className="h-4 w-4 text-primary" />
              Structured Notes
            </CardTitle>
            <Badge variant="outline">
              {outputLanguage === "hinglish" ? "Hinglish" : "English"}
            </Badge>
          </div>
          <CardDescription>
            Definitions, concepts, formulas, examples &amp; exam-oriented notes.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-2.5">
          {!transcript ? (
            <div className="flex items-center justify-between gap-2 rounded-md border border-dashed border-border p-2.5 text-[11px] text-muted-foreground">
              <span>Acquire a transcript first before generating notes.</span>
              <Button size="sm" variant="outline" onClick={() => setActiveTab("transcript")}>
                Transcript
              </Button>
            </div>
          ) : (
            transcript.chunks.length > 1 && (
              <div className="space-y-1">
                <p className="text-[11px] text-muted-foreground">
                  Optional: select specific sections ({selectedChunks.length || "All"} selected)
                </p>
                <div className="flex flex-wrap gap-1">
                  {transcript.chunks.map((c) => {
                    const active = selectedChunks.includes(c.chunkIndex);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleChunkSelection(c.chunkIndex)}
                        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {formatSecondsToTimestamp(c.startSeconds)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )
          )}

          {!isSignedIn ? (
            <Button size="sm" variant="outline" className="w-full" onClick={openSignInPortal}>
              Sign In to Generate Notes
            </Button>
          ) : (
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                className="flex-1"
                disabled={isGenerating}
                onClick={() => void handleGenerate(Boolean(notes))}
              >
                {isGenerating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : notes ? (
                  <RefreshCw className="h-3.5 w-3.5" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {notes
                  ? selectedChunks.length > 0
                    ? "Notes from Selection"
                    : "Regenerate"
                  : selectedChunks.length > 0
                    ? "Generate from Selection"
                    : "Generate Notes"}
              </Button>

              {notes && (
                <>
                  <Button
                    size="icon"
                    variant="outline"
                    title="Edit notes Markdown"
                    onClick={handleStartEdit}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    title="Copy notes as Markdown"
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
                    variant={notes.isSaved ? "default" : "outline"}
                    title={notes.isSaved ? "Saved" : "Save notes"}
                    onClick={() => void handleToggleSave()}
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    title="Export notes as PDF"
                    onClick={() => {
                      if (apiClient && video) {
                        void triggerMaterialExportDownload(apiClient, {
                          videoId: video.videoId,
                          kind: "notes",
                          format: "pdf",
                          lang: outputLanguage
                        }).catch((err) =>
                          setErrorMessage(err instanceof Error ? err.message : "Export failed")
                        );
                      }
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    PDF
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

      {notes && isEditing && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Edit Study Notes (Markdown)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <textarea
              value={markdownDraft}
              onChange={(e) => setMarkdownDraft(e.target.value)}
              rows={12}
              className="w-full rounded-md border border-border bg-background p-2 font-mono text-[11px] text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <div className="flex gap-2">
              <Button size="sm" className="flex-1" onClick={() => void handleSaveEdits()}>
                <Save className="h-3.5 w-3.5" />
                Save Changes
              </Button>
              <Button size="sm" variant="outline" onClick={() => setIsEditing(false)}>
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {notes && !isEditing && notes.customMarkdown && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle>Edited Notes</CardTitle>
              <Badge variant="success">Custom</Badge>
            </div>
          </CardHeader>
          <CardContent>
            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-foreground/90">
              {notes.customMarkdown}
            </pre>
          </CardContent>
        </Card>
      )}

      {notes && !isEditing && !notes.customMarkdown && (
        <div className="space-y-2.5">
          {notes.definitions.length > 0 && (
            <Card>
              <CardHeader className="pb-1.5">
                <CardTitle>Definitions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {notes.definitions.map((d, idx) => (
                  <div key={idx} className="rounded border border-border/60 bg-background/50 p-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{d.term}</span>
                      {d.startSeconds !== undefined && (
                        <button
                          type="button"
                          onClick={() => handleSeek(d.startSeconds ?? 0)}
                          className="inline-flex items-center gap-1 rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] text-primary"
                        >
                          <Clock className="h-2.5 w-2.5" />
                          {formatSecondsToTimestamp(d.startSeconds)}
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-muted-foreground">{d.definition}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {notes.importantConcepts.length > 0 && (
            <Card>
              <CardHeader className="pb-1.5">
                <CardTitle>Important Concepts</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {notes.importantConcepts.map((c, idx) => (
                  <div key={idx} className="rounded border border-border/60 bg-background/50 p-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{c.title}</span>
                      {c.startSeconds !== undefined && (
                        <button
                          type="button"
                          onClick={() => handleSeek(c.startSeconds ?? 0)}
                          className="inline-flex items-center gap-1 rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] text-primary"
                        >
                          <Clock className="h-2.5 w-2.5" />
                          {formatSecondsToTimestamp(c.startSeconds)}
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-muted-foreground">{c.explanation}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {notes.formulas.length > 0 && (
            <Card>
              <CardHeader className="pb-1.5">
                <CardTitle>Formulas</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {notes.formulas.map((f, idx) => (
                  <div key={idx} className="rounded border border-border/60 bg-background/50 p-2">
                    <p className="font-semibold text-foreground">{f.name}</p>
                    <code className="mt-1 block rounded bg-muted px-2 py-1 font-mono text-[11px] text-primary">
                      {f.expression}
                    </code>
                    <p className="mt-1 text-muted-foreground">{f.explanation}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {notes.examples.length > 0 && (
            <Card>
              <CardHeader className="pb-1.5">
                <CardTitle>Examples</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {notes.examples.map((ex, idx) => (
                  <div key={idx} className="rounded border border-border/60 bg-background/50 p-2">
                    <p className="font-semibold text-foreground">{ex.title}</p>
                    <p className="mt-1 text-muted-foreground">{ex.description}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {notes.technicalExplanations.length > 0 && (
            <Card>
              <CardHeader className="pb-1.5">
                <CardTitle>Technical Explanations</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {notes.technicalExplanations.map((tech, idx) => (
                  <div key={idx} className="rounded border border-border/60 bg-background/50 p-2">
                    <p className="font-semibold text-foreground">{tech.topic}</p>
                    <p className="mt-1 text-muted-foreground">{tech.explanation}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {notes.examOrientedNotes.length > 0 && (
            <Card>
              <CardHeader className="pb-1.5">
                <CardTitle>Exam-Oriented Notes</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {notes.examOrientedNotes.map((exam, idx) => (
                  <div key={idx} className="rounded border border-amber-500/30 bg-amber-500/5 p-2">
                    <p className="font-medium text-foreground">{exam.point}</p>
                    <p className="mt-1 text-[11px] text-amber-300/90">
                      Exam focus: {exam.highYieldReason}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
