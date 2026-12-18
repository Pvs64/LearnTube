import { z } from "zod";
import type { FlashcardKnownStatus } from "./revision";

export const reviewRatingSchema = z.enum(["again", "hard", "good", "easy"]);

export const reviewFlashcardSrsSchema = z.object({
  rating: reviewRatingSchema
});

export const updateLearningGoalsSchema = z.object({
  dailyVideosTarget: z.number().int().min(1).max(20).optional(),
  dailyCardsTarget: z.number().int().min(5).max(200).optional(),
  weeklyQuizzesTarget: z.number().int().min(1).max(50).optional(),
  remindersEnabled: z.boolean().optional()
});

export const exportKindSchema = z.enum(["notes", "transcript", "flashcards", "quiz"]);
export const exportFormatSchema = z.enum(["pdf", "md", "txt", "srt", "vtt", "csv", "json"]);

export type ReviewRating = z.infer<typeof reviewRatingSchema>;
export type ReviewFlashcardSrsInput = z.infer<typeof reviewFlashcardSrsSchema>;
export type UpdateLearningGoalsInput = z.infer<typeof updateLearningGoalsSchema>;
export type ExportKind = z.infer<typeof exportKindSchema>;
export type ExportFormat = z.infer<typeof exportFormatSchema>;

export interface LearningGoalsDto {
  dailyVideosTarget: number;
  dailyCardsTarget: number;
  weeklyQuizzesTarget: number;
  remindersEnabled: boolean;
}

export interface SubjectProgressDto {
  subject: string;
  itemsCount: number;
  masteredCards: number;
  totalCards: number;
}

export interface WeeklyActivityDayDto {
  date: string;
  videosProcessed: number;
  quizzesCompleted: number;
  cardsReviewed: number;
}

export interface RevisionRecommendationDto {
  id: string;
  priority: "high" | "medium" | "low";
  reason: string;
  actionLabel: string;
  videoId?: string;
  topic?: string;
}

export interface DueFlashcardDto {
  id: string;
  videoId: string;
  question: string;
  answer: string;
  topic: string;
  intervalDays: number;
  repetitions: number;
  nextReviewAt: string;
}

export interface LearningAnalyticsDto {
  videosProcessed: number;
  transcriptsProcessed: number;
  summariesGenerated: number;
  totalQuizAttempts: number;
  averageQuizScorePercent: number;
  totalFlashcards: number;
  masteredFlashcards: number;
  dueFlashcardsCount: number;
  dueFlashcards: DueFlashcardDto[];
  weakTopics: string[];
  currentStreakDays: number;
  longestStreakDays: number;
  weeklyActivity: WeeklyActivityDayDto[];
  subjectProgress: SubjectProgressDto[];
  goals: LearningGoalsDto;
  recommendations: RevisionRecommendationDto[];
}

export interface Sm2State {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
}

export interface Sm2UpdateResult extends Sm2State {
  nextReviewAt: string;
  lastReviewedAt: string;
  status: FlashcardKnownStatus;
}

/**
 * Computes the next SM-2 spaced repetition review schedule for a flashcard.
 */
export function computeNextSm2Schedule(
  current: Partial<Sm2State>,
  rating: ReviewRating,
  now = new Date()
): Sm2UpdateResult {
  const qualityMap: Record<ReviewRating, number> = {
    again: 1,
    hard: 3,
    good: 4,
    easy: 5
  };
  const q = qualityMap[rating];

  let easeFactor = current.easeFactor ?? 2.5;
  let repetitions = current.repetitions ?? 0;
  let intervalDays = current.intervalDays ?? 0;

  if (q < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    if (repetitions === 0) {
      intervalDays = 1;
    } else if (repetitions === 1) {
      intervalDays = 6;
    } else {
      intervalDays = Math.max(1, Math.round(intervalDays * easeFactor));
    }
    repetitions += 1;
  }

  easeFactor = Math.max(
    1.3,
    Number((easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))).toFixed(2))
  );

  const nextReview = new Date(now);
  nextReview.setUTCDate(nextReview.getUTCDate() + intervalDays);

  return {
    easeFactor,
    intervalDays,
    repetitions,
    lastReviewedAt: now.toISOString(),
    nextReviewAt: nextReview.toISOString(),
    status: q >= 4 ? "known" : "unknown"
  };
}

/**
 * Computes current and longest consecutive study streaks from `YYYY-MM-DD` UTC activity dates.
 */
export function computeStudyStreak(
  activityDates: readonly string[],
  now = new Date()
): { currentStreakDays: number; longestStreakDays: number } {
  const uniqueSorted = Array.from(new Set(activityDates)).sort();
  if (uniqueSorted.length === 0) {
    return { currentStreakDays: 0, longestStreakDays: 0 };
  }

  const toUtcDayNumber = (dateStr: string): number => {
    const [y = 1970, m = 1, d = 1] = dateStr.split("-").map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
  };

  const dayNumbers = uniqueSorted.map(toUtcDayNumber);
  let longest = 1;
  let running = 1;

  for (let i = 1; i < dayNumbers.length; i++) {
    const prev = dayNumbers[i - 1] ?? 0;
    const curr = dayNumbers[i] ?? 0;
    if (curr === prev + 1) {
      running += 1;
      longest = Math.max(longest, running);
    } else if (curr > prev + 1) {
      running = 1;
    }
  }

  const todayDay = Math.floor(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 86_400_000
  );
  const lastActiveDay = dayNumbers[dayNumbers.length - 1] ?? -1;

  // Current streak stays active if the user studied today or yesterday.
  let current = 0;
  if (todayDay - lastActiveDay <= 1) {
    current = 1;
    for (let i = dayNumbers.length - 1; i > 0; i--) {
      const curr = dayNumbers[i] ?? 0;
      const prev = dayNumbers[i - 1] ?? 0;
      if (curr === prev + 1) {
        current += 1;
      } else {
        break;
      }
    }
  }

  return {
    currentStreakDays: current,
    longestStreakDays: longest
  };
}
