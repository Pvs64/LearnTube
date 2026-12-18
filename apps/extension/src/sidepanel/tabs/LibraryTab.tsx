import type {
  ExtensionTabId,
  LibraryItemKind,
  LibraryWorkspaceDto,
  RecentVideoDto,
  YouTubeVideoMetadata
} from "@learntube/shared";
import {
  AlertTriangle,
  BookmarkPlus,
  ExternalLink,
  Folder,
  FolderKanban,
  FolderPlus,
  History,
  Loader2,
  PlayCircle,
  Search,
  Trash2
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { useAuthSession } from "../context/AuthContext";
import { useExtensionStore } from "../store/useExtensionStore";

interface LibraryTabProps {
  video: YouTubeVideoMetadata | null;
}

const KIND_TO_TAB: Record<LibraryItemKind, ExtensionTabId> = {
  video: "overview",
  transcript: "transcript",
  summary: "summary",
  notes: "notes",
  flashcards: "flashcards",
  quiz: "quiz"
};

export function LibraryTab({ video }: LibraryTabProps): React.JSX.Element {
  const { apiClient, isSignedIn, openSignInPortal } = useAuthSession();
  const setActiveVideo = useExtensionStore((s) => s.setActiveVideo);
  const setActiveTab = useExtensionStore((s) => s.setActiveTab);
  const setProcessingStatus = useExtensionStore((s) => s.setProcessingStatus);

  const [workspace, setWorkspace] = useState<LibraryWorkspaceDto>({
    folders: [],
    items: [],
    recentVideos: []
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFolderId, setSelectedFolderId] = useState<string>("");
  const [selectedKind, setSelectedKind] = useState<LibraryItemKind | "">("");
  const [newFolderName, setNewFolderName] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    if (!apiClient || !isSignedIn) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiClient.getLibraryWorkspace({
        ...(searchQuery.trim() ? { q: searchQuery.trim() } : {}),
        ...(selectedFolderId ? { folderId: selectedFolderId } : {}),
        ...(selectedKind ? { kind: selectedKind } : {})
      });
      setWorkspace(data);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to load learning library");
    } finally {
      setIsLoading(false);
    }
  }, [apiClient, isSignedIn, searchQuery, selectedFolderId, selectedKind]);

  useEffect(() => {
    if (isSignedIn) {
      void loadWorkspace();
    }
  }, [isSignedIn, loadWorkspace]);

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiClient || !newFolderName.trim()) return;
    setErrorMessage(null);
    try {
      await apiClient.createFolder({ name: newFolderName.trim() });
      setNewFolderName("");
      await loadWorkspace();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to create folder");
    }
  };

  const handleDeleteFolder = async (folderId: string) => {
    if (!apiClient) return;
    try {
      await apiClient.deleteFolder(folderId);
      if (selectedFolderId === folderId) setSelectedFolderId("");
      await loadWorkspace();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to delete folder");
    }
  };

  const handleSaveCurrentVideo = async () => {
    if (!apiClient || !video) return;
    setErrorMessage(null);
    try {
      await apiClient.saveLibraryItem({
        videoId: video.videoId,
        kind: "video",
        title: video.title,
        folderId:
          selectedFolderId && selectedFolderId !== "unfiled" ? selectedFolderId : null
      });
      setProcessingStatus("completed", "Saved video to Learning Library");
      await loadWorkspace();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to save video");
    }
  };

  const handleMoveItem = async (itemId: string, folderId: string | null) => {
    if (!apiClient) return;
    try {
      await apiClient.moveLibraryItem(itemId, folderId);
      await loadWorkspace();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to move item");
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!apiClient) return;
    try {
      await apiClient.deleteLibraryItem(itemId);
      await loadWorkspace();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to delete item");
    }
  };

  const handleDeleteVideo = async (videoRecordId: string) => {
    if (!apiClient) return;
    try {
      await apiClient.deleteVideo(videoRecordId);
      await loadWorkspace();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to delete video");
    }
  };

  const handleResumeSession = (
    target: Pick<RecentVideoDto, "videoId" | "url" | "title" | "channelName" | "thumbnailUrl" | "isShorts">,
    targetTab: ExtensionTabId = "overview"
  ) => {
    setActiveVideo({
      videoId: target.videoId,
      url: target.url,
      title: target.title,
      channelName: target.channelName,
      thumbnailUrl: target.thumbnailUrl,
      isShorts: target.isShorts,
      detectedAt: new Date().toISOString()
    });
    setActiveTab(targetTab);
  };

  if (!isSignedIn) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">
            <FolderKanban className="h-4 w-4 text-primary" />
            Learning Library
          </CardTitle>
          <CardDescription>
            Sign in via Clerk Sync Host to save videos, organize subject folders, and resume
            previous sessions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button size="sm" className="w-full" onClick={openSignInPortal}>
            Sign In to Open Library
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-1.5">
              <FolderKanban className="h-4 w-4 text-primary" />
              Learning Library
            </CardTitle>
            {video && (
              <Button size="sm" variant="default" onClick={() => void handleSaveCurrentVideo()}>
                <BookmarkPlus className="h-3.5 w-3.5" />
                Save Video
              </Button>
            )}
          </div>
          <CardDescription>
            Organize saved learning materials by subject folder and resume anytime.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-2.5">
          <form onSubmit={(e) => void handleCreateFolder(e)} className="flex gap-1.5">
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="New subject folder (e.g. DBMS, DSA)..."
              className="flex-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs placeholder:text-muted-foreground"
            />
            <Button type="submit" size="sm" variant="secondary" disabled={!newFolderName.trim()}>
              <FolderPlus className="h-3.5 w-3.5" />
              Add
            </Button>
          </form>

          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setSelectedFolderId("")}
              className={`rounded-md border px-2 py-1 text-[11px] ${
                selectedFolderId === ""
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-muted/40 text-muted-foreground"
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setSelectedFolderId("unfiled")}
              className={`rounded-md border px-2 py-1 text-[11px] ${
                selectedFolderId === "unfiled"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-muted/40 text-muted-foreground"
              }`}
            >
              Unfiled
            </button>
            {workspace.folders.map((folder) => (
              <div key={folder.id} className="inline-flex items-center">
                <button
                  type="button"
                  onClick={() => setSelectedFolderId(folder.id)}
                  className={`inline-flex items-center gap-1 rounded-l-md border px-2 py-1 text-[11px] ${
                    selectedFolderId === folder.id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Folder className="h-3 w-3" />
                  {folder.name} ({folder.itemCount})
                </button>
                <button
                  type="button"
                  aria-label={`Delete folder ${folder.name}`}
                  onClick={() => void handleDeleteFolder(folder.id)}
                  className="rounded-r-md border border-l-0 border-border bg-muted/40 px-1.5 py-1 text-[11px] text-muted-foreground hover:text-red-400"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <div className="flex gap-1.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search saved materials..."
                className="w-full rounded-md border border-border bg-background py-1.5 pl-7 pr-2 text-xs"
              />
            </div>
            <select
              aria-label="Filter by material kind"
              value={selectedKind}
              onChange={(e) => setSelectedKind(e.target.value as LibraryItemKind | "")}
              className="rounded-md border border-border bg-background px-2 py-1.5 text-xs"
            >
              <option value="">All types</option>
              <option value="video">Videos</option>
              <option value="transcript">Transcripts</option>
              <option value="summary">Summaries</option>
              <option value="notes">Notes</option>
              <option value="flashcards">Flashcards</option>
              <option value="quiz">Quizzes</option>
            </select>
          </div>

          {errorMessage && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-red-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle>Saved Items ({workspace.items.length})</CardTitle>
            {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />}
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {workspace.items.length === 0 ? (
            <p className="py-2 text-center text-xs text-muted-foreground">
              No saved items match your current filter.
            </p>
          ) : (
            workspace.items.map((item) => (
              <div
                key={item.id}
                className="space-y-1.5 rounded-md border border-border bg-background/60 p-2.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <Badge variant="secondary" className="capitalize">
                        {item.kind}
                      </Badge>
                      <span className="truncate font-medium text-foreground">{item.title}</span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {item.videoTitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete ${item.title}`}
                    onClick={() => void handleDeleteItem(item.id)}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <select
                    aria-label={`Folder for ${item.title}`}
                    value={item.folderId ?? ""}
                    onChange={(e) =>
                      void handleMoveItem(item.id, e.target.value ? e.target.value : null)
                    }
                    className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px] text-muted-foreground"
                  >
                    <option value="">Unfiled</option>
                    {workspace.folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      handleResumeSession(
                        {
                          videoId: item.videoId,
                          url: `https://www.youtube.com/watch?v=${item.videoId}`,
                          title: item.videoTitle,
                          channelName: item.channelName,
                          thumbnailUrl: item.thumbnailUrl,
                          isShorts: false
                        },
                        KIND_TO_TAB[item.kind]
                      )
                    }
                  >
                    <PlayCircle className="h-3 w-3" />
                    Resume
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-1.5">
            <History className="h-4 w-4 text-primary" />
            Recently Viewed ({workspace.recentVideos.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {workspace.recentVideos.length === 0 ? (
            <p className="py-2 text-center text-xs text-muted-foreground">
              Videos you open on YouTube will appear here.
            </p>
          ) : (
            workspace.recentVideos.map((rv) => (
              <div
                key={rv.id}
                className="flex gap-2.5 rounded-md border border-border bg-background/60 p-2 text-xs"
              >
                <img
                  src={rv.thumbnailUrl}
                  alt={rv.title}
                  className="h-12 w-20 shrink-0 rounded object-cover"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-1">
                    <p className="line-clamp-1 font-medium text-foreground">{rv.title}</p>
                    <a
                      href={rv.url}
                      target="_blank"
                      rel="noreferrer"
                      title="Open on YouTube"
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {rv.hasTranscript && <Badge variant="outline">Transcript</Badge>}
                    {rv.hasSummary && <Badge variant="outline">Summary</Badge>}
                    {rv.hasNotes && <Badge variant="outline">Notes</Badge>}
                    {rv.hasFlashcards && <Badge variant="outline">Cards</Badge>}
                    {rv.hasQuiz && <Badge variant="outline">Quiz</Badge>}
                  </div>

                  <div className="flex items-center justify-between pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleResumeSession(rv, "overview")}
                      className="text-[11px] font-medium text-primary hover:underline"
                    >
                      Resume Session
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete video ${rv.title}`}
                      onClick={() => void handleDeleteVideo(rv.id)}
                      className="text-[11px] text-muted-foreground hover:text-red-400"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
