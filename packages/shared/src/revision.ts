import { z } from "zod";
import { outputLanguageSchema } from "./schemas";
import { isValidYouTubeVideoId } from "./youtube";

export const difficultySchema = z.enum(["easy", "medium", "hard"]);
export const quizDifficultySchema = z.enum(["easy", "medium", "hard", "mixed"]);
export const flashcardStatusSchema = z.enum(["unseen", "known", "unknown"]);

export const generateFlashcardsSchema = z.object({
  videoId: z.string().trim().refine((val) => isValidYouTubeVideoId(val), {
    message: "Must be a valid 11-character YouTube video ID"
  }),
  language: outputLanguageSchema.default("english"),
  count: z.number().int().min(3).max(30).default(10),
  difficulty: quizDifficultySchema.default("mixed"),
  forceRegenerate: z.boolean().optional().default(false)
});

export const updateFlashcardSchema = z.object({
  status: flashcardStatusSchema.optional(),
  isFavorite: z.boolean().optional()
});

export const generateQuizSchema = z.object({
  videoId: z.string().trim().refine((val) => isValidYouTubeVideoId(val), {
    message: "Must be a valid 11-character YouTube video ID"
  }),
  language: outputLanguageSchema.default("english"),
  questionCount: z.number().int().min(3).max(20).default(5),
  difficulty: quizDifficultySchema.default("mixed"),
  topicFilter: z.string().trim().max(120).optional(),
  forceRegenerate: z.boolean().optional().default(false)
});

export const submitQuizSchema = z.object({
  answers: z
    .array(
      z.object({
        questionIndex: z.number().int().min(0),
        selectedOptionIndex: z.number().int().min(0).max(5)
      })
    )
    .min(1, "At least one answer must be submitted")
});

export type DifficultyLevel = z.infer<typeof difficultySchema>;
export type QuizDifficultyFilter = z.infer<typeof quizDifficultySchema>;
export type FlashcardKnownStatus = z.infer<typeof flashcardStatusSchema>;
export type GenerateFlashcardsInput = z.infer<typeof generateFlashcardsSchema>;
export type UpdateFlashcardInput = z.infer<typeof updateFlashcardSchema>;
export type GenerateQuizInput = z.infer<typeof generateQuizSchema>;
export type SubmitQuizInput = z.infer<typeof submitQuizSchema>;

export interface FlashcardDto {
  id: string;
  setId: string;
  index: number;
  question: string;
  answer: string;
  topic: string;
  difficulty: DifficultyLevel;
  status: FlashcardKnownStatus;
  isFavorite: boolean;
  sourceTimestampSeconds?: number;
}

export interface FlashcardSetDto {
  id: string;
  videoId: string;
  transcriptRef: string;
  language: "english" | "hinglish";
  topics: string[];
  cards: FlashcardDto[];
  isSaved: boolean;
  modelUsed: string;
  createdAt: string;
  updatedAt: string;
}

export interface QuizQuestionDto {
  index: number;
  question: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string;
  topic: string;
  difficulty: DifficultyLevel;
  sourceTimestampSeconds?: number;
}

export interface QuizDto {
  id: string;
  videoId: string;
  transcriptRef: string;
  language: "english" | "hinglish";
  difficulty: QuizDifficultyFilter;
  topicFilter?: string;
  topics: string[];
  questions: QuizQuestionDto[];
  isSaved: boolean;
  modelUsed: string;
  createdAt: string;
  updatedAt: string;
}

export interface QuizQuestionResultDto {
  questionIndex: number;
  selectedOptionIndex: number;
  correctOptionIndex: number;
  isCorrect: boolean;
  explanation: string;
  topic: string;
}

export interface QuizAttemptDto {
  id: string;
  quizId: string;
  videoId: string;
  score: number;
  totalQuestions: number;
  accuracyPercent: number;
  weakTopics: string[];
  results: QuizQuestionResultDto[];
  submittedAt: string;
}

/**
 * Deduplicates generated flashcards or quiz questions by normalized prompt text.
 */
export function deduplicateByQuestion<T extends { question: string }>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];

  for (const item of items) {
    const key = item.question
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }

  return unique;
}

/**
 * Scores a quiz submission and identifies weak topics where the user missed questions.
 */
export function evaluateQuizAttempt(
  questions: readonly QuizQuestionDto[],
  submittedAnswers: readonly { questionIndex: number; selectedOptionIndex: number }[]
): {
  score: number;
  totalQuestions: number;
  accuracyPercent: number;
  weakTopics: string[];
  results: QuizQuestionResultDto[];
} {
  const answerByIndex = new Map<number, number>();
  for (const ans of submittedAnswers) {
    answerByIndex.set(ans.questionIndex, ans.selectedOptionIndex);
  }

  const topicStats = new Map<string, { total: number; wrong: number }>();
  const results: QuizQuestionResultDto[] = [];
  let score = 0;

  for (const q of questions) {
    const selected = answerByIndex.get(q.index) ?? -1;
    const isCorrect = selected === q.correctOptionIndex;
    if (isCorrect) {
      score += 1;
    }

    const stats = topicStats.get(q.topic) ?? { total: 0, wrong: 0 };
    stats.total += 1;
    if (!isCorrect) {
      stats.wrong += 1;
    }
    topicStats.set(q.topic, stats);

    results.push({
      questionIndex: q.index,
      selectedOptionIndex: selected,
      correctOptionIndex: q.correctOptionIndex,
      isCorrect,
      explanation: q.explanation,
      topic: q.topic
    });
  }

  const totalQuestions = questions.length;
  const accuracyPercent =
    totalQuestions === 0 ? 0 : Math.round((score / totalQuestions) * 100);

  const weakTopics = Array.from(topicStats.entries())
    .filter(([, s]) => s.wrong > 0 && (s.total - s.wrong) / s.total < 0.7)
    .sort((a, b) => b[1].wrong - a[1].wrong)
    .map(([topic]) => topic);

  return {
    score,
    totalQuestions,
    accuracyPercent,
    weakTopics,
    results
  };
}
