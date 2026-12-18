import {
  reviewFlashcardSrsSchema,
  updateLearningGoalsSchema,
  type ApiSuccessResponse,
  type FlashcardDto,
  type LearningAnalyticsDto,
  type LearningGoalsDto,
  type ReviewFlashcardSrsInput,
  type ReviewRating,
  type UpdateLearningGoalsInput
} from "@learntube/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { AppError } from "../lib/errors";
import { validateBody } from "../middleware/validate";
import {
  getUserLearningAnalytics,
  reviewFlashcardWithSpacedRepetition,
  updateUserLearningGoals
} from "../services/analytics.service";

export interface AnalyticsRouterDeps {
  getAnalyticsHandler?: (ownerId: string) => Promise<LearningAnalyticsDto>;
  reviewCardHandler?: (
    ownerId: string,
    cardId: string,
    rating: ReviewRating
  ) => Promise<{ card: FlashcardDto; nextReviewAt: string; intervalDays: number }>;
  updateGoalsHandler?: (
    userId: string,
    input: UpdateLearningGoalsInput
  ) => Promise<LearningGoalsDto>;
}

function readParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function createAnalyticsRouter(deps: AnalyticsRouterDeps = {}): Router {
  const router = Router();
  const handleGetAnalytics = deps.getAnalyticsHandler ?? getUserLearningAnalytics;
  const handleReviewCard = deps.reviewCardHandler ?? reviewFlashcardWithSpacedRepetition;
  const handleUpdateGoals = deps.updateGoalsHandler ?? updateUserLearningGoals;

  router.get(
    "/",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<LearningAnalyticsDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const analytics = await handleGetAnalytics(req.auth.userId);
        res.json({ success: true, data: analytics });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/spaced-repetition/:cardId/review",
    validateBody(reviewFlashcardSrsSchema),
    async (
      req: Request,
      res: Response<
        ApiSuccessResponse<{ card: FlashcardDto; nextReviewAt: string; intervalDays: number }>
      >,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const cardId = readParam(req.params.cardId);
        if (!cardId) {
          throw AppError.badRequest("Flashcard ID is required");
        }
        const { rating } = req.body as ReviewFlashcardSrsInput;
        const result = await handleReviewCard(req.auth.userId, cardId, rating);
        res.json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/goals",
    validateBody(updateLearningGoalsSchema),
    async (
      req: Request,
      res: Response<ApiSuccessResponse<LearningGoalsDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const updated = await handleUpdateGoals(
          req.auth.userId,
          req.body as UpdateLearningGoalsInput
        );
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
