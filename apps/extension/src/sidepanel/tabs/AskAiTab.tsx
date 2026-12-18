import {
  EXPLANATION_STYLE_OPTIONS,
  formatSecondsToTimestamp,
  type ChatMessageDto,
  type ExplanationStyle,
  type ExtensionMessage,
  type YouTubeVideoMetadata
} from "@learntube/shared";
import {
  AlertTriangle,
  Clock,
  Info,
  Loader2,
  MessageSquarePlus,
  MessageSquareText,
  Send
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { useAuthSession } from "../context/AuthContext";
import { useExtensionStore } from "../store/useExtensionStore";

interface AskAiTabProps {
  video: YouTubeVideoMetadata | null;
}

export function AskAiTab({ video }: AskAiTabProps): React.JSX.Element {
  const { apiClient, isSignedIn, openSignInPortal } = useAuthSession();
  const outputLanguage = useExtensionStore((s) => s.outputLanguage);
  const transcriptsByVideoId = useExtensionStore((s) => s.transcriptsByVideoId);
  const conversationsByVideoId = useExtensionStore((s) => s.conversationsByVideoId);
  const messagesByConversationId = useExtensionStore((s) => s.messagesByConversationId);
  const setConversationsForVideo = useExtensionStore((s) => s.setConversationsForVideo);
  const setMessagesForConversation = useExtensionStore((s) => s.setMessagesForConversation);
  const setActiveTab = useExtensionStore((s) => s.setActiveTab);
  const setProcessingStatus = useExtensionStore((s) => s.setProcessingStatus);

  const [style, setStyle] = useState<ExplanationStyle>("simple");
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const transcript = video ? (transcriptsByVideoId[video.videoId] ?? null) : null;
  const conversations = video ? (conversationsByVideoId[video.videoId] ?? []) : [];
  const messages: ChatMessageDto[] = selectedConversationId
    ? (messagesByConversationId[selectedConversationId] ?? [])
    : [];

  useEffect(() => {
    setSelectedConversationId(null);
    setErrorMessage(null);
  }, [video?.videoId]);

  useEffect(() => {
    if (!video || !apiClient || !isSignedIn) return;

    let cancelled = false;
    void apiClient
      .listConversations(video.videoId)
      .then((list) => {
        if (!cancelled) {
          setConversationsForVideo(video.videoId, list);
          if (list[0] && !selectedConversationId) {
            setSelectedConversationId(list[0].id);
          }
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [apiClient, isSignedIn, selectedConversationId, setConversationsForVideo, video]);

  useEffect(() => {
    if (!selectedConversationId || !apiClient || !isSignedIn) return;
    if (messagesByConversationId[selectedConversationId]) return;

    let cancelled = false;
    void apiClient
      .getConversationMessages(selectedConversationId)
      .then((list) => {
        if (!cancelled) {
          setMessagesForConversation(selectedConversationId, list);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [apiClient, isSignedIn, messagesByConversationId, selectedConversationId, setMessagesForConversation]);

  const handleSeek = (seconds: number) => {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) return;
    void chrome.runtime
      .sendMessage({ type: "SEEK_VIDEO", payload: { seconds } } satisfies ExtensionMessage)
      .catch(() => {});
  };

  const handleAsk = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!video) return;
    const trimmed = question.trim();
    if (trimmed.length < 2) return;

    if (!apiClient || !isSignedIn) {
      setErrorMessage("Sign in via Clerk Sync Host in Settings to chat with Ask AI.");
      return;
    }

    setErrorMessage(null);
    setIsSending(true);
    setProcessingStatus("processing", "Searching transcript & generating grounded answer...");

    try {
      const response = await apiClient.askQuestion({
        videoId: video.videoId,
        ...(selectedConversationId ? { conversationId: selectedConversationId } : {}),
        question: trimmed,
        language: outputLanguage,
        style
      });

      const convId = response.conversation.id;
      setSelectedConversationId(convId);

      const updatedConversations = [
        response.conversation,
        ...conversations.filter((c) => c.id !== convId)
      ];
      setConversationsForVideo(video.videoId, updatedConversations);

      const prevMessages = messagesByConversationId[convId] ?? [];
      setMessagesForConversation(convId, [
        ...prevMessages,
        response.userMessage,
        response.assistantMessage
      ]);

      setQuestion("");
      setProcessingStatus("completed", "Ask AI answered");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to ask question";
      setErrorMessage(message);
      setProcessingStatus("error", message);
    } finally {
      setIsSending(false);
    }
  };

  if (!video) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Ask AI (RAG)</CardTitle>
          <CardDescription>
            Open a YouTube video to ask transcript-grounded questions with timestamp citations.
          </CardDescription>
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
              <MessageSquareText className="h-4 w-4 text-primary" />
              Ask AI
            </CardTitle>
            <div className="flex items-center gap-1">
              <Badge variant="outline">
                {outputLanguage === "hinglish" ? "Hinglish" : "English"}
              </Badge>
              <Button
                size="sm"
                variant="ghost"
                title="Start new conversation"
                onClick={() => setSelectedConversationId(null)}
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                New
              </Button>
            </div>
          </div>

          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {EXPLANATION_STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.description}
                onClick={() => setStyle(opt.id)}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                  style === opt.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {conversations.length > 0 && (
            <select
              aria-label="Conversation history"
              value={selectedConversationId ?? ""}
              onChange={(e) => setSelectedConversationId(e.target.value || null)}
              className="mt-2 w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs text-foreground"
            >
              <option value="">+ New Conversation</option>
              {conversations.map((conv) => (
                <option key={conv.id} value={conv.id}>
                  {conv.title} ({conv.messageCount} msgs)
                </option>
              ))}
            </select>
          )}
        </CardHeader>

        <CardContent className="space-y-3">
          {!transcript && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-dashed border-border p-2.5 text-[11px] text-muted-foreground">
              <span>Acquire a transcript first to ground Ask AI answers.</span>
              <Button size="sm" variant="outline" onClick={() => setActiveTab("transcript")}>
                Transcript
              </Button>
            </div>
          )}

          {!isSignedIn && (
            <Button size="sm" variant="outline" className="w-full" onClick={openSignInPortal}>
              Sign In to Use Ask AI
            </Button>
          )}

          <div className="max-h-[340px] space-y-2.5 overflow-y-auto pr-0.5">
            {messages.length === 0 ? (
              <div className="rounded-md border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
                Ask any doubt about <span className="font-medium text-foreground">{video.title}</span>
                . Answers cite exact video timestamps and flag anything outside the lecture.
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-lg border p-2.5 text-xs ${
                    msg.role === "user"
                      ? "ml-6 border-primary/40 bg-primary/10 text-foreground"
                      : "mr-3 border-border bg-background/80 text-foreground/95"
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {msg.role === "user" ? "You" : "LearnTube AI"}
                    </span>
                    {msg.role === "assistant" && (
                      <Badge variant={msg.groundedInVideo ? "success" : "warning"}>
                        {msg.groundedInVideo ? "Grounded" : "Beyond Video"}
                      </Badge>
                    )}
                  </div>

                  <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>

                  {msg.beyondVideoScopeNote && (
                    <div className="mt-2 flex items-start gap-1.5 rounded border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{msg.beyondVideoScopeNote}</span>
                    </div>
                  )}

                  {msg.citations.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5 border-t border-border/60 pt-2">
                      {msg.citations.map((cit, idx) => (
                        <button
                          key={`${cit.chunkIndex}-${idx}`}
                          type="button"
                          title={cit.excerpt}
                          onClick={() => handleSeek(cit.startSeconds)}
                          className="inline-flex items-center gap-1 rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-primary hover:bg-primary/25"
                        >
                          <Clock className="h-2.5 w-2.5" />
                          {formatSecondsToTimestamp(cit.startSeconds)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {errorMessage && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-red-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleAsk(e)} className="flex items-center gap-1.5">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a question about this video..."
              disabled={isSending || !isSignedIn}
              className="flex-1 rounded-md border border-border bg-background px-2.5 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
            />
            <Button
              type="submit"
              size="icon"
              disabled={isSending || !isSignedIn || question.trim().length < 2}
              aria-label="Send question"
            >
              {isSending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
