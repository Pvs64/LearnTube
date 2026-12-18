import {
  computeNextSm2Schedule,
  computeStudyStreak,
  type DueFlashcardDto,
  type FlashcardDto,
  type LearningAnalyticsDto,
  type LearningGoalsDto,
  type ReviewRating,
  type RevisionRecommendationDto,
  type SubjectProgressDto,
  type UpdateLearningGoalsInput,
  type WeeklyActivityDayDto
} from "@learntube/shared";
import { isValidObjectId } from "mongoose";
import { AppError } from "../lib/errors";
import {
  FlashcardModel,
  FolderModel,
  LibraryItemModel,
  QuizAttemptModel,
  SummaryModel,
  TranscriptModel,
  UserModel,
  VideoModel
} from "../models";
import { mapFlashcardToDto } from "./revision.service";

function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export async function getUserLearningAnalytics(
  ownerId: string,
  now = new Date()
): Promise<LearningAnalyticsDto> {
  const [
    user,
    videos,
    transcriptsCount,
    summariesCount,
    attempts,
    flashcards,
    folders,
    libraryItems
  ] = await Promise.all([
    UserModel.findById(ownerId),
    VideoModel.find({ ownerId }).select("videoId title createdAt lastViewedAt"),
    TranscriptModel.countDocuments({ ownerId }),
    SummaryModel.countDocuments({ ownerId }),
    QuizAttemptModel.find({ ownerId }).sort({ createdAt: -1 }),
    FlashcardModel.find({ ownerId }),
    FolderModel.find({ ownerId }),
    LibraryItemModel.find({ ownerId }).select("videoId folderRef")
  ]);

  const totalQuizAttempts = attempts.length;
  const averageQuizScorePercent =
    totalQuizAttempts === 0
      ? 0
      : Math.round(
          attempts.reduce((sum, a) => sum + a.accuracyPercent, 0) / totalQuizAttempts
        );

  const weakTopicFreq = new Map<string, number>();
  for (const att of attempts) {
    for (const topic of att.weakTopics) {
      weakTopicFreq.set(topic, (weakTopicFreq.get(topic) ?? 0) + 1);
    }
  }
  for (const card of flashcards) {
    if (card.status === "unknown") {
      weakTopicFreq.set(card.topic, (weakTopicFreq.get(card.topic) ?? 0) + 1);
    }
  }

  const weakTopics = Array.from(weakTopicFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([topic]) => topic);

  const dueCardsRaw = flashcards
    .filter((c) => !c.nextReviewAt || c.nextReviewAt.getTime() <= now.getTime())
    .sort((a, b) => (a.nextReviewAt?.getTime() ?? 0) - (b.nextReviewAt?.getTime() ?? 0));

  const dueFlashcards: DueFlashcardDto[] = dueCardsRaw.slice(0, 15).map((c) => ({
    id: String(c._id),
    videoId: c.videoId,
    question: c.question,
    answer: c.answer,
    topic: c.topic,
    intervalDays: c.intervalDays ?? 0,
    repetitions: c.repetitions ?? 0,
    nextReviewAt: (c.nextReviewAt ?? now).toISOString()
  }));

  const masteredFlashcards = flashcards.filter((c) => c.status === "known").length;

  // Compute study streaks across videos, quiz attempts, and flashcard reviews
  const activityDates: string[] = [];
  for (const v of videos) {
    activityDates.push(toUtcDateKey(v.lastViewedAt ?? v.createdAt));
  }
  for (const att of attempts) {
    activityDates.push(toUtcDateKey(att.createdAt));
  }
  for (const card of flashcards) {
    if (card.lastReviewedAt) {
      activityDates.push(toUtcDateKey(card.lastReviewedAt));
    }
  }
  const { currentStreakDays, longestStreakDays } = computeStudyStreak(activityDates, now);

  // Build 7-day weekly activity window
  const weeklyMap = new Map<string, WeeklyActivityDayDto>();
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(now);
    d.setUTCDate(d.getUTCDate() - offset);
    const key = toUtcDateKey(d);
    weeklyMap.set(key, {
      date: key,
      videosProcessed: 0,
      quizzesCompleted: 0,
      cardsReviewed: 0
    });
  }

  for (const v of videos) {
    const bucket = weeklyMap.get(toUtcDateKey(v.createdAt));
    if (bucket) bucket.videosProcessed += 1;
  }
  for (const att of attempts) {
    const bucket = weeklyMap.get(toUtcDateKey(att.createdAt));
    if (bucket) bucket.quizzesCompleted += 1;
  }
  for (const card of flashcards) {
    if (card.lastReviewedAt) {
      const bucket = weeklyMap.get(toUtcDateKey(card.lastReviewedAt));
      if (bucket) bucket.cardsReviewed += 1;
    }
  }

  // Subject progress by folder
  const folderById = new Map(folders.map((f) => [String(f._id), f.name]));
  const subjectBuckets = new Map<
    string,
    { videoIds: Set<string>; itemsCount: number; masteredCards: number; totalCards: number }
  >();

  for (const item of libraryItems) {
    const subjectName = item.folderRef
      ? (folderById.get(String(item.folderRef)) ?? "General")
      : "Unfiled";
    const entry = subjectBuckets.get(subjectName) ?? {
      videoIds: new Set<string>(),
      itemsCount: 0,
      masteredCards: 0,
      totalCards: 0
    };
    entry.itemsCount += 1;
    entry.videoIds.add(item.videoId);
    subjectBuckets.set(subjectName, entry);
  }

  for (const entry of subjectBuckets.values()) {
    for (const card of flashcards) {
      if (entry.videoIds.has(card.videoId)) {
        entry.totalCards += 1;
        if (card.status === "known") entry.masteredCards += 1;
      }
    }
  }

  const subjectProgress: SubjectProgressDto[] = Array.from(subjectBuckets.entries()).map(
    ([subject, stats]) => ({
      subject,
      itemsCount: stats.itemsCount,
      masteredCards: stats.masteredCards,
      totalCards: stats.totalCards
    })
  );

  // Personalized revision recommendations
  const recommendations: RevisionRecommendationDto[] = [];
  if (dueCardsRaw.length > 0) {
    recommendations.push({
      id: "rec-srs-due",
      priority: "high",
      reason: `${dueCardsRaw.length} spaced-repetition flashcard${
        dueCardsRaw.length === 1 ? " is" : "s are"
      } due for review today.`,
      actionLabel: "Review Due Cards",
      videoId: dueCardsRaw[0]?.videoId
    });
  }
  if (weakTopics[0]) {
    recommendations.push({
      id: "rec-weak-topic",
      priority: "high",
      reason: `Focus on "${weakTopics[0]}" — identified as a weak topic across your quizzes/cards.`,
      actionLabel: "Practice Quiz",
      topic: weakTopics[0]
    });
  }
  if (videos.length > transcriptsCount && videos[0]) {
    recommendations.push({
      id: "rec-unprocessed-video",
      priority: "medium",
      reason: `You have ${videos.length - transcriptsCount} detected video(s) without transcripts yet.`,
      actionLabel: "Add Transcript",
      videoId: videos[0].videoId
    });
  }

  const goals: LearningGoalsDto = {
    dailyVideosTarget: user?.learningGoals?.dailyVideosTarget ?? 2,
    dailyCardsTarget: user?.learningGoals?.dailyCardsTarget ?? 20,
    weeklyQuizzesTarget: user?.learningGoals?.weeklyQuizzesTarget ?? 5,
    remindersEnabled: user?.learningGoals?.remindersEnabled ?? true
  };

  return {
    videosProcessed: videos.length,
    transcriptsProcessed: transcriptsCount,
    summariesGenerated: summariesCount,
    totalQuizAttempts,
    averageQuizScorePercent,
    totalFlashcards: flashcards.length,
    masteredFlashcards,
    dueFlashcardsCount: dueCardsRaw.length,
    dueFlashcards,
    weakTopics,
    currentStreakDays,
    longestStreakDays,
    weeklyActivity: Array.from(weeklyMap.values()),
    subjectProgress,
    goals,
    recommendations
  };
}

export async function reviewFlashcardWithSpacedRepetition(
  ownerId: string,
  cardId: string,
  rating: ReviewRating
): Promise<{ card: FlashcardDto; nextReviewAt: string; intervalDays: number }> {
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

  const next = computeNextSm2Schedule(
    {
      easeFactor: card.easeFactor,
      intervalDays: card.intervalDays,
      repetitions: card.repetitions
    },
    rating
  );

  card.easeFactor = next.easeFactor;
  card.intervalDays = next.intervalDays;
  card.repetitions = next.repetitions;
  card.lastReviewedAt = new Date(next.lastReviewedAt);
  card.nextReviewAt = new Date(next.nextReviewAt);
  card.status = next.status;
  await card.save();

  return {
    card: mapFlashcardToDto(card),
    nextReviewAt: next.nextReviewAt,
    intervalDays: next.intervalDays
  };
}

export async function updateUserLearningGoals(
  userId: string,
  input: UpdateLearningGoalsInput
): Promise<LearningGoalsDto> {
  const update: Record<string, unknown> = {};
  if (input.dailyVideosTarget !== undefined) {
    update["learningGoals.dailyVideosTarget"] = input.dailyVideosTarget;
  }
  if (input.dailyCardsTarget !== undefined) {
    update["learningGoals.dailyCardsTarget"] = input.dailyCardsTarget;
  }
  if (input.weeklyQuizzesTarget !== undefined) {
    update["learningGoals.weeklyQuizzesTarget"] = input.weeklyQuizzesTarget;
  }
  if (input.remindersEnabled !== undefined) {
    update["learningGoals.remindersEnabled"] = input.remindersEnabled;
  }

  const user = await UserModel.findByIdAndUpdate(
    userId,
    { $set: update },
    { new: true }
  );
  if (!user) {
    throw AppError.notFound("User not found");
  }

  return {
    dailyVideosTarget: user.learningGoals.dailyVideosTarget,
    dailyCardsTarget: user.learningGoals.dailyCardsTarget,
    weeklyQuizzesTarget: user.learningGoals.weeklyQuizzesTarget,
    remindersEnabled: user.learningGoals.remindersEnabled
  };
}
