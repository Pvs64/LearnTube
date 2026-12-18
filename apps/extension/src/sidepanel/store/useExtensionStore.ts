import type {
  ChatMessageDto,
  ConversationDto,
  ExtensionTabId,
  FlashcardSetDto,
  NotesDto,
  OutputLanguage,
  ProcessingJobDto,
  ProcessingStatus,
  QuizAttemptDto,
  QuizDto,
  SummaryDepth,
  SummaryDto,
  TranscriptDto,
  TranslationDto,
  YouTubeVideoMetadata
} from "@learntube/shared";
import { create } from "zustand";
import { STORAGE_KEYS } from "../../lib/storage";

export interface ExtensionState {
  activeVideo: YouTubeVideoMetadata | null;
  activeTab: ExtensionTabId;
  outputLanguage: OutputLanguage;
  processingStatus: ProcessingStatus;
  statusMessage: string;
  settingsOpen: boolean;
  transcriptsByVideoId: Record<string, TranscriptDto>;
  translationsByKey: Record<string, TranslationDto>;
  summariesByKey: Record<string, SummaryDto>;
  notesByKey: Record<string, NotesDto>;
  conversationsByVideoId: Record<string, ConversationDto[]>;
  messagesByConversationId: Record<string, ChatMessageDto[]>;
  flashcardsByKey: Record<string, FlashcardSetDto>;
  quizzesByKey: Record<string, QuizDto>;
  quizAttemptsByVideoId: Record<string, QuizAttemptDto[]>;
  activeJob: ProcessingJobDto | null;
  setActiveVideo: (video: YouTubeVideoMetadata | null) => void;
  setActiveTab: (tab: ExtensionTabId) => void;
  setOutputLanguage: (language: OutputLanguage) => void;
  setProcessingStatus: (status: ProcessingStatus, message?: string) => void;
  setSettingsOpen: (open: boolean) => void;
  setTranscriptForVideo: (videoId: string, transcript: TranscriptDto | null) => void;
  setTranslation: (
    videoId: string,
    language: OutputLanguage,
    translation: TranslationDto | null
  ) => void;
  setSummary: (
    videoId: string,
    depth: SummaryDepth,
    language: OutputLanguage,
    summary: SummaryDto | null
  ) => void;
  setNotes: (videoId: string, language: OutputLanguage, notes: NotesDto | null) => void;
  setConversationsForVideo: (videoId: string, conversations: ConversationDto[]) => void;
  setMessagesForConversation: (conversationId: string, messages: ChatMessageDto[]) => void;
  setFlashcardSet: (
    videoId: string,
    language: OutputLanguage,
    setDto: FlashcardSetDto | null
  ) => void;
  setQuiz: (videoId: string, language: OutputLanguage, quiz: QuizDto | null) => void;
  setQuizAttemptsForVideo: (videoId: string, attempts: QuizAttemptDto[]) => void;
  setActiveJob: (job: ProcessingJobDto | null) => void;
  hydratePreferences: () => Promise<void>;
}

interface StoredPreferences {
  outputLanguage?: OutputLanguage;
}

export const useExtensionStore = create<ExtensionState>((set) => ({
  activeVideo: null,
  activeTab: "overview",
  outputLanguage: "english",
  processingStatus: "idle",
  statusMessage: "Open any YouTube video to get started",
  settingsOpen: false,
  transcriptsByVideoId: {},
  translationsByKey: {},
  summariesByKey: {},
  notesByKey: {},
  conversationsByVideoId: {},
  messagesByConversationId: {},
  flashcardsByKey: {},
  quizzesByKey: {},
  quizAttemptsByVideoId: {},
  activeJob: null,

  setActiveVideo: (video) =>
    set((state) => ({
      activeVideo: video,
      processingStatus: video ? "ready" : "idle",
      statusMessage: video
        ? `Detected: ${video.title}`
        : "Open any YouTube video to get started",
      activeTab: state.activeTab,
      activeJob: null
    })),

  setActiveTab: (activeTab) => set({ activeTab }),

  setOutputLanguage: (outputLanguage) => {
    set({ outputLanguage });
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      void chrome.storage.local.set({
        [STORAGE_KEYS.PREFERENCES]: { outputLanguage } satisfies StoredPreferences
      });
    }
  },

  setProcessingStatus: (processingStatus, statusMessage) =>
    set((state) => ({
      processingStatus,
      statusMessage: statusMessage ?? state.statusMessage
    })),

  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),

  setTranscriptForVideo: (videoId, transcript) =>
    set((state) => {
      const next = { ...state.transcriptsByVideoId };
      if (transcript) {
        next[videoId] = transcript;
      } else {
        delete next[videoId];
      }
      return { transcriptsByVideoId: next };
    }),

  setTranslation: (videoId, language, translation) =>
    set((state) => {
      const key = `${videoId}:${language}`;
      const next = { ...state.translationsByKey };
      if (translation) {
        next[key] = translation;
      } else {
        delete next[key];
      }
      return { translationsByKey: next };
    }),

  setSummary: (videoId, depth, language, summary) =>
    set((state) => {
      const key = `${videoId}:${depth}:${language}`;
      const next = { ...state.summariesByKey };
      if (summary) {
        next[key] = summary;
      } else {
        delete next[key];
      }
      return { summariesByKey: next };
    }),

  setNotes: (videoId, language, notes) =>
    set((state) => {
      const key = `${videoId}:${language}`;
      const next = { ...state.notesByKey };
      if (notes) {
        next[key] = notes;
      } else {
        delete next[key];
      }
      return { notesByKey: next };
    }),

  setConversationsForVideo: (videoId, conversations) =>
    set((state) => ({
      conversationsByVideoId: {
        ...state.conversationsByVideoId,
        [videoId]: conversations
      }
    })),

  setMessagesForConversation: (conversationId, messages) =>
    set((state) => ({
      messagesByConversationId: {
        ...state.messagesByConversationId,
        [conversationId]: messages
      }
    })),

  setFlashcardSet: (videoId, language, setDto) =>
    set((state) => {
      const key = `${videoId}:${language}`;
      const next = { ...state.flashcardsByKey };
      if (setDto) {
        next[key] = setDto;
      } else {
        delete next[key];
      }
      return { flashcardsByKey: next };
    }),

  setQuiz: (videoId, language, quiz) =>
    set((state) => {
      const key = `${videoId}:${language}`;
      const next = { ...state.quizzesByKey };
      if (quiz) {
        next[key] = quiz;
      } else {
        delete next[key];
      }
      return { quizzesByKey: next };
    }),

  setQuizAttemptsForVideo: (videoId, attempts) =>
    set((state) => ({
      quizAttemptsByVideoId: {
        ...state.quizAttemptsByVideoId,
        [videoId]: attempts
      }
    })),

  setActiveJob: (activeJob) => set({ activeJob }),

  hydratePreferences: async () => {
    if (typeof chrome === "undefined" || !chrome.storage?.local) {
      return;
    }
    try {
      const result = await chrome.storage.local.get(STORAGE_KEYS.PREFERENCES);
      const prefs = result[STORAGE_KEYS.PREFERENCES] as StoredPreferences | undefined;
      if (prefs?.outputLanguage === "english" || prefs?.outputLanguage === "hinglish") {
        set({ outputLanguage: prefs.outputLanguage });
      }
    } catch {
      // Ignore storage errors in non-extension test environments.
    }
  }
}));
