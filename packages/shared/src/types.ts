export type OutputLanguage = "english" | "hinglish";

export type ExtensionTabId =
  | "overview"
  | "transcript"
  | "summary"
  | "notes"
  | "ask-ai"
  | "flashcards"
  | "quiz"
  | "library";

export type ProcessingStatus =
  | "idle"
  | "detecting"
  | "ready"
  | "processing"
  | "completed"
  | "error";

export interface YouTubeVideoMetadata {
  videoId: string;
  url: string;
  title: string;
  channelName?: string;
  thumbnailUrl: string;
  isShorts: boolean;
  detectedAt: string;
}

export interface TabDefinition {
  id: ExtensionTabId;
  label: string;
  purpose: string;
}

export const EXTENSION_TABS: readonly TabDefinition[] = [
  { id: "overview", label: "Overview", purpose: "Current video and learning actions" },
  { id: "transcript", label: "Transcript", purpose: "Video transcript" },
  { id: "summary", label: "Summary", purpose: "AI-generated summaries" },
  { id: "notes", label: "Notes", purpose: "Structured notes" },
  { id: "ask-ai", label: "Ask AI", purpose: "Chat interface" },
  { id: "flashcards", label: "Flashcards", purpose: "Revision cards" },
  { id: "quiz", label: "Quiz", purpose: "MCQ practice" },
  { id: "library", label: "Library", purpose: "Saved learning materials" }
] as const;

export const OUTPUT_LANGUAGES: readonly { id: OutputLanguage; label: string; description: string }[] = [
  { id: "english", label: "English", description: "Professional, natural English" },
  { id: "hinglish", label: "Hinglish", description: "Natural Hindi-English mix in Roman script" }
] as const;

export type ExtensionMessage =
  | {
      type: "VIDEO_DETECTED";
      payload: YouTubeVideoMetadata;
    }
  | {
      type: "VIDEO_CLEARED";
      payload: { url: string; reason: "not-a-video" | "navigated-away" };
    }
  | {
      type: "REQUEST_ACTIVE_VIDEO";
    }
  | {
      type: "ACTIVE_VIDEO_UPDATED";
      payload: YouTubeVideoMetadata | null;
    }
  | {
      type: "SEEK_VIDEO";
      payload: { seconds: number };
    };
