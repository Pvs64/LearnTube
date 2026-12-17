import { z } from "zod";
import { isValidYouTubeVideoId } from "./youtube";

export const outputLanguageSchema = z.enum(["english", "hinglish"]);
export const themePreferenceSchema = z.enum(["dark", "light"]);
export const subscriptionPlanSchema = z.enum(["free", "pro"]);
export const subscriptionStatusSchema = z.enum([
  "active",
  "trialing",
  "past_due",
  "canceled",
  "expired"
]);

export const updatePreferencesSchema = z.object({
  outputLanguage: outputLanguageSchema.optional(),
  theme: themePreferenceSchema.optional()
});

export const upsertVideoSchema = z.object({
  videoId: z
    .string()
    .trim()
    .refine((val) => isValidYouTubeVideoId(val), {
      message: "Must be a valid 11-character YouTube video ID"
    }),
  url: z.string().url("Must be a valid video URL"),
  title: z.string().trim().min(1, "Video title is required").max(300),
  channelName: z.string().trim().max(150).optional(),
  thumbnailUrl: z.string().url("Must be a valid thumbnail URL").optional(),
  isShorts: z.boolean().optional().default(false)
});

export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;
export type UpsertVideoInput = z.infer<typeof upsertVideoSchema>;

export interface UserPreferencesDto {
  outputLanguage: z.infer<typeof outputLanguageSchema>;
  theme: z.infer<typeof themePreferenceSchema>;
}

export interface UserProfileDto {
  id: string;
  clerkId: string;
  email: string;
  fullName?: string;
  avatarUrl?: string;
  preferences: UserPreferencesDto;
  subscription: {
    plan: z.infer<typeof subscriptionPlanSchema>;
    status: z.infer<typeof subscriptionStatusSchema>;
  };
  createdAt: string;
  updatedAt: string;
}

export interface VideoDto {
  id: string;
  ownerId: string;
  videoId: string;
  url: string;
  title: string;
  channelName?: string;
  thumbnailUrl: string;
  isShorts: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
