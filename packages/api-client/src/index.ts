import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  AskAiResponseDto,
  AskQuestionInput,
  BillingHistoryEntryDto,
  ChatMessageDto,
  CheckoutSessionDto,
  ConversationDto,
  CreateCheckoutInput,
  CreateFolderInput,
  FetchLicensedTranscriptInput,
  FlashcardDto,
  FlashcardSetDto,
  FolderDto,
  GenerateFlashcardsInput,
  GenerateNotesInput,
  GenerateQuizInput,
  GenerateSummaryInput,
  IndexEmbeddingsInput,
  LibraryItemDto,
  LibraryItemKind,
  LibraryWorkspaceDto,
  NotesDto,
  OutputLanguage,
  ProcessingJobDto,
  QuizAttemptDto,
  QuizDto,
  RecentVideoDto,
  SaveLibraryItemInput,
  SubmitQuizInput,
  SubscriptionStatusDto,
  SummaryDepth,
  SummaryDto,
  TranscriptDto,
  TranscriptSearchMatch,
  TranslateSelectionInput,
  TranslateSelectionResultDto,
  TranslateTranscriptInput,
  TranslationDto,
  UpdateFlashcardInput,
  UpdateFolderInput,
  UpdateNotesInput,
  UpdatePreferencesInput,
  UploadTextTranscriptInput,
  UpsertVideoInput,
  UsageSummaryDto,
  UserProfileDto,
  VideoDto
} from "@learntube/shared";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface LearnTubeApiClientOptions {
  baseUrl: string;
  getToken: () => Promise<string | null> | string | null;
}

/**
 * Typed HTTP client for LearnTube AI Backend API.
 * Attaches the Clerk session Bearer token to every authenticated request.
 */
export class LearnTubeApiClient {
  private readonly baseUrl: string;
  private readonly getToken: () => Promise<string | null> | string | null;

  constructor(options: LearnTubeApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.getToken = options.getToken;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await this.getToken();
    const headers = new Headers(init.headers);
    if (!headers.has("Content-Type") && init.body && !(init.body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
    }
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers
    });

    const contentType = response.headers.get("content-type") ?? "";
    const isJson = contentType.includes("application/json");
    const body = isJson ? ((await response.json()) as unknown) : null;

    if (!response.ok) {
      const errorPayload = body as ApiErrorResponse | null;
      throw new ApiClientError(
        response.status,
        errorPayload?.error?.code ?? "API_ERROR",
        errorPayload?.error?.message ?? `Request failed with status ${response.status}`,
        errorPayload?.error?.details
      );
    }

    const successPayload = body as ApiSuccessResponse<T>;
    return successPayload.data;
  }

  getHealth(): Promise<{ status: string; database: string; timestamp: string }> {
    return this.request("/api/health");
  }

  getMe(): Promise<UserProfileDto> {
    return this.request("/api/users/me");
  }

  updatePreferences(input: UpdatePreferencesInput): Promise<UserProfileDto> {
    return this.request("/api/users/me/preferences", {
      method: "PATCH",
      body: JSON.stringify(input)
    });
  }

  listVideos(): Promise<VideoDto[]> {
    return this.request("/api/videos");
  }

  upsertVideo(input: UpsertVideoInput): Promise<VideoDto> {
    return this.request("/api/videos", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  getVideo(id: string): Promise<VideoDto> {
    return this.request(`/api/videos/${encodeURIComponent(id)}`);
  }

  deleteVideo(id: string): Promise<{ deleted: true; id: string }> {
    return this.request(`/api/videos/${encodeURIComponent(id)}`, {
      method: "DELETE"
    });
  }

  uploadTextTranscript(input: UploadTextTranscriptInput): Promise<TranscriptDto> {
    return this.request("/api/transcripts/upload-text", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  uploadAudioTranscript(input: {
    file: File | Blob;
    fileName: string;
    videoId: string;
    title?: string;
    language?: string;
    authorized: boolean;
  }): Promise<{ job: ProcessingJobDto }> {
    const formData = new FormData();
    formData.append("audio", input.file, input.fileName);
    formData.append("videoId", input.videoId);
    formData.append("authorized", String(input.authorized));
    if (input.title) formData.append("title", input.title);
    if (input.language) formData.append("language", input.language);

    return this.request("/api/transcripts/upload-audio", {
      method: "POST",
      body: formData
    });
  }

  fetchLicensedTranscript(input: FetchLicensedTranscriptInput): Promise<TranscriptDto> {
    return this.request("/api/transcripts/fetch-licensed", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  getTranscript(videoId: string): Promise<TranscriptDto> {
    return this.request(`/api/transcripts/${encodeURIComponent(videoId)}`);
  }

  searchTranscript(videoId: string, query: string): Promise<TranscriptSearchMatch[]> {
    const q = encodeURIComponent(query);
    return this.request(`/api/transcripts/${encodeURIComponent(videoId)}/search?q=${q}`);
  }

  getProcessingJob(jobId: string): Promise<ProcessingJobDto> {
    return this.request(`/api/processing/${encodeURIComponent(jobId)}`);
  }

  retryProcessingJob(jobId: string): Promise<ProcessingJobDto> {
    return this.request(`/api/processing/retry/${encodeURIComponent(jobId)}`, {
      method: "POST"
    });
  }

  translateTranscript(input: TranslateTranscriptInput): Promise<TranslationDto> {
    return this.request("/api/translation", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  translateTranscriptAsync(input: TranslateTranscriptInput): Promise<{ job: ProcessingJobDto }> {
    return this.request("/api/translation/async", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  getTranslation(videoId: string, lang: OutputLanguage): Promise<TranslationDto> {
    return this.request(
      `/api/translation/${encodeURIComponent(videoId)}?lang=${encodeURIComponent(lang)}`
    );
  }

  translateSelection(input: TranslateSelectionInput): Promise<TranslateSelectionResultDto> {
    return this.request("/api/translation/selection", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  generateSummary(input: GenerateSummaryInput): Promise<SummaryDto> {
    return this.request("/api/summaries/generate", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  generateSummaryAsync(input: GenerateSummaryInput): Promise<{ job: ProcessingJobDto }> {
    return this.request("/api/summaries/generate-async", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  getSummary(videoId: string, depth: SummaryDepth, lang: OutputLanguage): Promise<SummaryDto> {
    return this.request(
      `/api/summaries/${encodeURIComponent(videoId)}?depth=${encodeURIComponent(depth)}&lang=${encodeURIComponent(lang)}`
    );
  }

  toggleSummarySaved(id: string, isSaved: boolean): Promise<SummaryDto> {
    return this.request(`/api/summaries/${encodeURIComponent(id)}/save`, {
      method: "PATCH",
      body: JSON.stringify({ isSaved })
    });
  }

  generateNotes(input: GenerateNotesInput): Promise<NotesDto> {
    return this.request("/api/notes/generate", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  getNotes(videoId: string, lang: OutputLanguage): Promise<NotesDto> {
    return this.request(
      `/api/notes/${encodeURIComponent(videoId)}?lang=${encodeURIComponent(lang)}`
    );
  }

  updateNotes(
    videoId: string,
    lang: OutputLanguage,
    input: UpdateNotesInput
  ): Promise<NotesDto> {
    return this.request(
      `/api/notes/${encodeURIComponent(videoId)}?lang=${encodeURIComponent(lang)}`,
      {
        method: "PATCH",
        body: JSON.stringify(input)
      }
    );
  }

  askQuestion(input: AskQuestionInput): Promise<AskAiResponseDto> {
    return this.request("/api/chat/ask", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  indexEmbeddings(
    input: IndexEmbeddingsInput
  ): Promise<{ embeddedCount: number; totalChunks: number }> {
    return this.request("/api/chat/embeddings", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  listConversations(videoId: string): Promise<ConversationDto[]> {
    return this.request(`/api/chat/conversations/${encodeURIComponent(videoId)}`);
  }

  getConversationMessages(conversationId: string): Promise<ChatMessageDto[]> {
    return this.request(
      `/api/chat/conversations/${encodeURIComponent(conversationId)}/messages`
    );
  }

  generateFlashcards(input: GenerateFlashcardsInput): Promise<FlashcardSetDto> {
    return this.request("/api/flashcards/generate", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  getFlashcardSet(videoId: string, lang: OutputLanguage): Promise<FlashcardSetDto> {
    return this.request(
      `/api/flashcards/${encodeURIComponent(videoId)}?lang=${encodeURIComponent(lang)}`
    );
  }

  updateFlashcard(cardId: string, input: UpdateFlashcardInput): Promise<FlashcardDto> {
    return this.request(`/api/flashcards/cards/${encodeURIComponent(cardId)}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    });
  }

  toggleFlashcardSetSaved(setId: string, isSaved: boolean): Promise<FlashcardSetDto> {
    return this.request(`/api/flashcards/sets/${encodeURIComponent(setId)}/save`, {
      method: "PATCH",
      body: JSON.stringify({ isSaved })
    });
  }

  generateQuiz(input: GenerateQuizInput): Promise<QuizDto> {
    return this.request("/api/quizzes/generate", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  getQuiz(videoId: string, lang: OutputLanguage): Promise<QuizDto> {
    return this.request(
      `/api/quizzes/${encodeURIComponent(videoId)}?lang=${encodeURIComponent(lang)}`
    );
  }

  submitQuiz(quizId: string, input: SubmitQuizInput): Promise<QuizAttemptDto> {
    return this.request(`/api/quizzes/${encodeURIComponent(quizId)}/submit`, {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  listQuizAttempts(videoId: string): Promise<QuizAttemptDto[]> {
    return this.request(`/api/quizzes/${encodeURIComponent(videoId)}/attempts`);
  }

  getLibraryWorkspace(filters?: {
    q?: string;
    folderId?: string;
    kind?: LibraryItemKind;
  }): Promise<LibraryWorkspaceDto> {
    const params = new URLSearchParams();
    if (filters?.q) params.set("q", filters.q);
    if (filters?.folderId) params.set("folderId", filters.folderId);
    if (filters?.kind) params.set("kind", filters.kind);
    const qs = params.toString();
    return this.request(`/api/library${qs ? `?${qs}` : ""}`);
  }

  listRecentVideos(): Promise<RecentVideoDto[]> {
    return this.request("/api/library/recent");
  }

  createFolder(input: CreateFolderInput): Promise<FolderDto> {
    return this.request("/api/library/folders", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  updateFolder(folderId: string, input: UpdateFolderInput): Promise<FolderDto> {
    return this.request(`/api/library/folders/${encodeURIComponent(folderId)}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    });
  }

  deleteFolder(folderId: string): Promise<{ deleted: true; id: string }> {
    return this.request(`/api/library/folders/${encodeURIComponent(folderId)}`, {
      method: "DELETE"
    });
  }

  saveLibraryItem(input: SaveLibraryItemInput): Promise<LibraryItemDto> {
    return this.request("/api/library/items", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  moveLibraryItem(itemId: string, folderId: string | null): Promise<LibraryItemDto> {
    return this.request(`/api/library/items/${encodeURIComponent(itemId)}/move`, {
      method: "PATCH",
      body: JSON.stringify({ folderId })
    });
  }

  deleteLibraryItem(itemId: string): Promise<{ deleted: true; id: string }> {
    return this.request(`/api/library/items/${encodeURIComponent(itemId)}`, {
      method: "DELETE"
    });
  }

  getSubscriptionStatus(): Promise<SubscriptionStatusDto> {
    return this.request("/api/subscriptions/status");
  }

  createCheckoutSession(input: CreateCheckoutInput): Promise<CheckoutSessionDto> {
    return this.request("/api/subscriptions/checkout", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  cancelSubscription(): Promise<SubscriptionStatusDto> {
    return this.request("/api/subscriptions/cancel", {
      method: "POST"
    });
  }

  downgradeToFree(): Promise<SubscriptionStatusDto> {
    return this.request("/api/subscriptions/downgrade", {
      method: "POST"
    });
  }

  getBillingHistory(): Promise<BillingHistoryEntryDto[]> {
    return this.request("/api/subscriptions/billing-history");
  }

  getUsageSummary(): Promise<UsageSummaryDto> {
    return this.request("/api/usage");
  }
}
