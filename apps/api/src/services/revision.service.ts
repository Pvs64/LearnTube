import {
  containsDevanagariScript,
  deduplicateByQuestion,
  evaluateQuizAttempt,
  formatSecondsToTimestamp,
  type DifficultyLevel,
  type FlashcardDto,
  type FlashcardSetDto,
  type GenerateFlashcardsInput,
  type GenerateQuizInput,
  type OutputLanguage,
  type QuizAttemptDto,
  type QuizDifficultyFilter,
  type QuizDto,
  type QuizQuestionDto,
  type SubmitQuizInput,
  type UpdateFlashcardInput
} from "@learntube/shared";
import { isValidObjectId } from "mongoose";
import OpenAI from "openai";
import type { ApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import {
  FlashcardModel,
  FlashcardSetModel,
  QuizAttemptModel,
  QuizModel,
  TranscriptChunkModel,
  TranscriptModel,
  UsageLogModel,
  type FlashcardDocument,
  type FlashcardSetDocument,
  type QuizAttemptDocument,
  type QuizDocument
} from "../models";

export interface GeneratedFlashcardDraft {
  question: string;
  answer: string;
  topic: string;
  difficulty: DifficultyLevel;
  sourceTimestampSeconds?: number;
}

export interface GeneratedQuizQuestionDraft {
  question: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string;
  topic: string;
  difficulty: DifficultyLevel;
  sourceTimestampSeconds?: number;
}

export interface RevisionAiProvider {
  readonly modelName: string;
  generateFlashcards(input: {
    content: string;
    language: OutputLanguage;
    count: number;
    difficulty: QuizDifficultyFilter;
  }): Promise<{ cards: GeneratedFlashcardDraft[]; tokensUsed: number }>;
  generateQuiz(input: {
    content: string;
    language: OutputLanguage;
    questionCount: number;
    difficulty: QuizDifficultyFilter;
    topicFilter?: string;
  }): Promise<{ questions: GeneratedQuizQuestionDraft[]; tokensUsed: number }>;
}

function getLanguageDirective(language: OutputLanguage): string {
  if (language === "hinglish") {
    return "Write all questions, answers, options, and explanations in natural Hinglish (conversational Hindi-English mix strictly in Roman script — NEVER Devanagari script and NEVER pure Hindi). Keep technical terms in English.";
  }
  return "Write all questions, answers, options, and explanations in clear, professional English while preserving technical terms.";
}

function normalizeDifficulty(val: unknown): DifficultyLevel {
  if (val === "easy" || val === "medium" || val === "hard") return val;
  return "medium";
}

export class OpenAIRevisionAiProvider implements RevisionAiProvider {
  readonly modelName: string;
  private readonly client: OpenAI;

  constructor(apiKey: string, modelName = "gpt-4o-mini") {
    this.client = new OpenAI({ apiKey });
    this.modelName = modelName;
  }

  async generateFlashcards(input: {
    content: string;
    language: OutputLanguage;
    count: number;
    difficulty: QuizDifficultyFilter;
  }): Promise<{ cards: GeneratedFlashcardDraft[]; tokensUsed: number }> {
    const response = await this.client.chat.completions.create({
      model: this.modelName,
      temperature: 0.3,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: [
            "You generate high-quality active-recall flashcards strictly from the provided video transcript.",
            "Every card must be relevant, factually consistent with the transcript, non-duplicative, and concise.",
            getLanguageDirective(input.language)
          ].join(" ")
        },
        {
          role: "user",
          content: [
            `Generate ${input.count} unique flashcards (difficulty target: ${input.difficulty}).`,
            input.content,
            "",
            'Return JSON: {"cards": [{"question": string, "answer": string, "topic": string, "difficulty": "easy"|"medium"|"hard", "sourceTimestampSeconds": number | null}]}'
          ].join("\n")
        }
      ]
    });

    const raw = response.choices[0]?.message?.content ?? "{}";
    if (input.language === "hinglish" && containsDevanagariScript(raw)) {
      throw new AppError(
        502,
        "HINGLISH_SCRIPT_VIOLATION",
        "Hinglish flashcards must use Roman script only"
      );
    }

    const parsed = JSON.parse(raw) as { cards?: unknown[] };
    const rawCards = Array.isArray(parsed.cards) ? parsed.cards : [];

    const valid: GeneratedFlashcardDraft[] = [];
    for (const item of rawCards) {
      const c = item as Record<string, unknown>;
      if (typeof c.question !== "string" || typeof c.answer !== "string") continue;
      if (!c.question.trim() || !c.answer.trim()) continue;
      valid.push({
        question: c.question.trim(),
        answer: c.answer.trim(),
        topic: typeof c.topic === "string" && c.topic.trim() ? c.topic.trim() : "General",
        difficulty: normalizeDifficulty(c.difficulty),
        ...(typeof c.sourceTimestampSeconds === "number"
          ? { sourceTimestampSeconds: Math.max(0, c.sourceTimestampSeconds) }
          : {})
      });
    }

    return {
      cards: deduplicateByQuestion(valid).slice(0, input.count),
      tokensUsed: response.usage?.total_tokens ?? 0
    };
  }

  async generateQuiz(input: {
    content: string;
    language: OutputLanguage;
    questionCount: number;
    difficulty: QuizDifficultyFilter;
    topicFilter?: string;
  }): Promise<{ questions: GeneratedQuizQuestionDraft[]; tokensUsed: number }> {
    const topicLine = input.topicFilter
      ? `Focus specifically on topic: "${input.topicFilter}".`
      : "Cover the core topics taught in the lecture.";

    const response = await this.client.chat.completions.create({
      model: this.modelName,
      temperature: 0.25,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: [
            "You create multiple-choice questions strictly grounded in the video transcript.",
            "Questions must be relevant, factually consistent, non-duplicative, unambiguous, have 4 distinct options, and include a clear explanation for why the correct option is right.",
            getLanguageDirective(input.language)
          ].join(" ")
        },
        {
          role: "user",
          content: [
            `Generate ${input.questionCount} unique 4-option MCQs (difficulty: ${input.difficulty}). ${topicLine}`,
            input.content,
            "",
            'Return JSON: {"questions": [{"question": string, "options": [string, string, string, string], "correctOptionIndex": 0|1|2|3, "explanation": string, "topic": string, "difficulty": "easy"|"medium"|"hard", "sourceTimestampSeconds": number | null}]}'
          ].join("\n")
        }
      ]
    });

    const raw = response.choices[0]?.message?.content ?? "{}";
    if (input.language === "hinglish" && containsDevanagariScript(raw)) {
      throw new AppError(
        502,
        "HINGLISH_SCRIPT_VIOLATION",
        "Hinglish quiz output must use Roman script only"
      );
    }

    const parsed = JSON.parse(raw) as { questions?: unknown[] };
    const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];

    const valid: GeneratedQuizQuestionDraft[] = [];
    for (const item of rawQuestions) {
      const q = item as Record<string, unknown>;
      if (typeof q.question !== "string" || !Array.isArray(q.options)) continue;
      const options = q.options
        .filter((o): o is string => typeof o === "string" && o.trim().length > 0)
        .map((o) => o.trim());
      if (options.length < 2) continue;

      const correctIdx =
        typeof q.correctOptionIndex === "number" &&
        q.correctOptionIndex >= 0 &&
        q.correctOptionIndex < options.length
          ? q.correctOptionIndex
          : 0;

      valid.push({
        question: q.question.trim(),
        options,
        correctOptionIndex: correctIdx,
        explanation:
          typeof q.explanation === "string" && q.explanation.trim()
            ? q.explanation.trim()
            : "Grounded in the video transcript.",
        topic: typeof q.topic === "string" && q.topic.trim() ? q.topic.trim() : "General",
        difficulty: normalizeDifficulty(q.difficulty),
        ...(typeof q.sourceTimestampSeconds === "number"
          ? { sourceTimestampSeconds: Math.max(0, q.sourceTimestampSeconds) }
          : {})
      });
    }

    return {
      questions: deduplicateByQuestion(valid).slice(0, input.questionCount),
      tokensUsed: response.usage?.total_tokens ?? 0
    };
  }
}

export function createRevisionAiProvider(env: ApiEnv): RevisionAiProvider {
  if (!env.OPENAI_API_KEY) {
    return {
      modelName: "unconfigured",
      async generateFlashcards() {
        throw AppError.badRequest("OPENAI_API_KEY is required for generating flashcards");
      },
      async generateQuiz() {
        throw AppError.badRequest("OPENAI_API_KEY is required for generating quizzes");
      }
    };
  }

  return new OpenAIRevisionAiProvider(env.OPENAI_API_KEY);
}

export type FlashcardLike = Pick<
  FlashcardDocument,
  | "_id"
  | "setRef"
  | "index"
  | "question"
  | "answer"
  | "topic"
  | "difficulty"
  | "status"
  | "isFavorite"
  | "sourceTimestampSeconds"
>;

export function mapFlashcardToDto(card: FlashcardLike): FlashcardDto {
  return {
    id: String(card._id),
    setId: String(card.setRef),
    index: card.index,
    question: card.question,
    answer: card.answer,
    topic: card.topic,
    difficulty: card.difficulty,
    status: card.status,
    isFavorite: card.isFavorite,
    sourceTimestampSeconds: card.sourceTimestampSeconds
  };
}

export function mapFlashcardSetToDto(
  setDoc: FlashcardSetDocument,
  cards: readonly FlashcardLike[]
): FlashcardSetDto {
  return {
    id: String(setDoc._id),
    videoId: setDoc.videoId,
    transcriptRef: String(setDoc.transcriptRef),
    language: setDoc.language,
    topics: setDoc.topics,
    cards: cards.map(mapFlashcardToDto),
    isSaved: setDoc.isSaved,
    modelUsed: setDoc.modelUsed,
    createdAt: setDoc.createdAt.toISOString(),
    updatedAt: setDoc.updatedAt.toISOString()
  };
}

export function mapQuizToDto(quiz: QuizDocument): QuizDto {
  return {
    id: String(quiz._id),
    videoId: quiz.videoId,
    transcriptRef: String(quiz.transcriptRef),
    language: quiz.language,
    difficulty: quiz.difficulty,
    topicFilter: quiz.topicFilter,
    topics: quiz.topics,
    questions: quiz.questions,
    isSaved: quiz.isSaved,
    modelUsed: quiz.modelUsed,
    createdAt: quiz.createdAt.toISOString(),
    updatedAt: quiz.updatedAt.toISOString()
  };
}

export function mapQuizAttemptToDto(attempt: QuizAttemptDocument): QuizAttemptDto {
  return {
    id: String(attempt._id),
    quizId: String(attempt.quizRef),
    videoId: attempt.videoId,
    score: attempt.score,
    totalQuestions: attempt.totalQuestions,
    accuracyPercent: attempt.accuracyPercent,
    weakTopics: attempt.weakTopics,
    results: attempt.results,
    submittedAt: attempt.createdAt.toISOString()
  };
}

async function loadTranscriptContext(ownerId: string, videoId: string) {
  const transcript = await TranscriptModel.findOne({ ownerId, videoId });
  if (!transcript) {
    throw AppError.notFound("Transcript must be acquired first");
  }
  const chunks = await TranscriptChunkModel.find({ transcriptRef: transcript._id }).sort({
    chunkIndex: 1
  });
  const content =
    chunks.length > 0
      ? chunks
          .map((c) => `[${formatSecondsToTimestamp(c.startSeconds)}]\n${c.text}`)
          .join("\n\n")
      : transcript.normalizedText || transcript.originalText;

  return { transcript, content };
}

export async function generateAndPersistFlashcards(options: {
  ownerId: string;
  input: GenerateFlashcardsInput;
  provider: RevisionAiProvider;
}): Promise<FlashcardSetDto> {
  const { ownerId, input, provider } = options;

  if (!input.forceRegenerate) {
    const existingSet = await FlashcardSetModel.findOne({
      ownerId,
      videoId: input.videoId,
      language: input.language
    });
    if (existingSet) {
      const cards = await FlashcardModel.find({ setRef: existingSet._id }).sort({ index: 1 });
      return mapFlashcardSetToDto(existingSet, cards);
    }
  }

  const { transcript, content } = await loadTranscriptContext(ownerId, input.videoId);
  const { cards: generatedCards, tokensUsed } = await provider.generateFlashcards({
    content,
    language: input.language,
    count: input.count,
    difficulty: input.difficulty
  });

  const uniqueTopics = Array.from(new Set(generatedCards.map((c) => c.topic)));

  const setDoc = await FlashcardSetModel.findOneAndUpdate(
    { ownerId, videoId: input.videoId, language: input.language },
    {
      $set: {
        transcriptRef: transcript._id,
        videoRef: transcript.videoRef,
        topics: uniqueTopics,
        modelUsed: provider.modelName
      },
      $setOnInsert: {
        ownerId,
        videoId: input.videoId,
        language: input.language,
        isSaved: false
      }
    },
    { upsert: true, new: true }
  );

  await FlashcardModel.deleteMany({ setRef: setDoc._id });

  const insertedCards =
    generatedCards.length > 0
      ? await FlashcardModel.insertMany(
          generatedCards.map((card, index) => ({
            ownerId,
            setRef: setDoc._id,
            videoId: input.videoId,
            index,
            question: card.question,
            answer: card.answer,
            topic: card.topic,
            difficulty: card.difficulty,
            status: "unseen" as const,
            isFavorite: false,
            sourceTimestampSeconds: card.sourceTimestampSeconds
          }))
        )
      : [];

  if (tokensUsed > 0) {
    await UsageLogModel.create({
      userId: ownerId,
      feature: "flashcards",
      units: tokensUsed,
      estimatedCostUsd: Number(((tokensUsed / 1_000_000) * 0.6).toFixed(6)),
      metadata: {
        videoId: input.videoId,
        language: input.language,
        cardCount: insertedCards.length
      }
    });
  }

  return mapFlashcardSetToDto(setDoc, insertedCards);
}

export async function getOwnedFlashcardSet(
  ownerId: string,
  videoId: string,
  language: OutputLanguage
): Promise<FlashcardSetDto | null> {
  const setDoc = await FlashcardSetModel.findOne({ ownerId, videoId, language });
  if (!setDoc) return null;
  const cards = await FlashcardModel.find({ setRef: setDoc._id }).sort({ index: 1 });
  return mapFlashcardSetToDto(setDoc, cards);
}

export async function updateOwnedFlashcard(
  ownerId: string,
  cardId: string,
  input: UpdateFlashcardInput
): Promise<FlashcardDto> {
  if (!isValidObjectId(cardId)) {
    throw AppError.badRequest("Invalid flashcard ID");
  }
  const card = await FlashcardModel.findById(cardId);
  if (!card) {
    throw AppError.notFound("Flashcard not found");
  }
  if (String(card.ownerId) !== ownerId) {
    throw AppError.forbidden("You do not have access to this flashcard");
  }
  if (input.status !== undefined) card.status = input.status;
  if (input.isFavorite !== undefined) card.isFavorite = input.isFavorite;
  await card.save();
  return mapFlashcardToDto(card);
}

export async function toggleFlashcardSetSaved(
  ownerId: string,
  setId: string,
  isSaved: boolean
): Promise<FlashcardSetDto> {
  if (!isValidObjectId(setId)) {
    throw AppError.badRequest("Invalid flashcard set ID");
  }
  const setDoc = await FlashcardSetModel.findById(setId);
  if (!setDoc) {
    throw AppError.notFound("Flashcard set not found");
  }
  if (String(setDoc.ownerId) !== ownerId) {
    throw AppError.forbidden("You do not have access to this flashcard set");
  }
  setDoc.isSaved = isSaved;
  await setDoc.save();
  const cards = await FlashcardModel.find({ setRef: setDoc._id }).sort({ index: 1 });
  return mapFlashcardSetToDto(setDoc, cards);
}

export async function generateAndPersistQuiz(options: {
  ownerId: string;
  input: GenerateQuizInput;
  provider: RevisionAiProvider;
}): Promise<QuizDto> {
  const { ownerId, input, provider } = options;

  if (!input.forceRegenerate) {
    const existing = await QuizModel.findOne({
      ownerId,
      videoId: input.videoId,
      language: input.language,
      difficulty: input.difficulty,
      ...(input.topicFilter ? { topicFilter: input.topicFilter } : {})
    }).sort({ createdAt: -1 });
    if (existing) {
      return mapQuizToDto(existing);
    }
  }

  const { transcript, content } = await loadTranscriptContext(ownerId, input.videoId);
  const { questions: drafts, tokensUsed } = await provider.generateQuiz({
    content,
    language: input.language,
    questionCount: input.questionCount,
    difficulty: input.difficulty,
    topicFilter: input.topicFilter
  });

  const questions: QuizQuestionDto[] = drafts.map((q, index) => ({
    index,
    question: q.question,
    options: q.options,
    correctOptionIndex: q.correctOptionIndex,
    explanation: q.explanation,
    topic: q.topic,
    difficulty: q.difficulty,
    sourceTimestampSeconds: q.sourceTimestampSeconds
  }));

  const topics = Array.from(new Set(questions.map((q) => q.topic)));

  const quiz = await QuizModel.create({
    ownerId,
    transcriptRef: transcript._id,
    videoRef: transcript.videoRef,
    videoId: input.videoId,
    language: input.language,
    difficulty: input.difficulty,
    topicFilter: input.topicFilter,
    topics,
    questions,
    isSaved: false,
    modelUsed: provider.modelName
  });

  if (tokensUsed > 0) {
    await UsageLogModel.create({
      userId: ownerId,
      feature: "quiz",
      units: tokensUsed,
      estimatedCostUsd: Number(((tokensUsed / 1_000_000) * 0.6).toFixed(6)),
      metadata: {
        videoId: input.videoId,
        language: input.language,
        questionCount: questions.length
      }
    });
  }

  return mapQuizToDto(quiz);
}

export async function getLatestOwnedQuiz(
  ownerId: string,
  videoId: string,
  language: OutputLanguage
): Promise<QuizDto | null> {
  const doc = await QuizModel.findOne({ ownerId, videoId, language }).sort({ createdAt: -1 });
  return doc ? mapQuizToDto(doc) : null;
}

export async function submitOwnedQuizAttempt(
  ownerId: string,
  quizId: string,
  input: SubmitQuizInput
): Promise<QuizAttemptDto> {
  if (!isValidObjectId(quizId)) {
    throw AppError.badRequest("Invalid quiz ID");
  }
  const quiz = await QuizModel.findById(quizId);
  if (!quiz) {
    throw AppError.notFound("Quiz not found");
  }
  if (String(quiz.ownerId) !== ownerId) {
    throw AppError.forbidden("You do not have access to this quiz");
  }

  const evaluation = evaluateQuizAttempt(quiz.questions, input.answers);
  const attempt = await QuizAttemptModel.create({
    ownerId,
    quizRef: quiz._id,
    videoId: quiz.videoId,
    score: evaluation.score,
    totalQuestions: evaluation.totalQuestions,
    accuracyPercent: evaluation.accuracyPercent,
    weakTopics: evaluation.weakTopics,
    results: evaluation.results
  });

  return mapQuizAttemptToDto(attempt);
}

export async function listOwnedQuizAttempts(
  ownerId: string,
  videoId: string
): Promise<QuizAttemptDto[]> {
  const docs = await QuizAttemptModel.find({ ownerId, videoId }).sort({ createdAt: -1 }).limit(20);
  return docs.map(mapQuizAttemptToDto);
}
