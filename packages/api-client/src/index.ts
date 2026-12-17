import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  UpdatePreferencesInput,
  UpsertVideoInput,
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
    if (!headers.has("Content-Type") && init.body) {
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
}
