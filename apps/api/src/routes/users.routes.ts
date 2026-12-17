import {
  updatePreferencesSchema,
  type ApiSuccessResponse,
  type UpdatePreferencesInput,
  type UserProfileDto
} from "@learntube/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { AppError } from "../lib/errors";
import { validateBody } from "../middleware/validate";
import { mapUserToDto, updateUserPreferences } from "../services/user.service";

export interface UsersRouterDeps {
  updatePreferences?: typeof updateUserPreferences;
}

export function createUsersRouter(deps: UsersRouterDeps = {}): Router {
  const router = Router();
  const updatePrefs = deps.updatePreferences ?? updateUserPreferences;

  router.get(
    "/me",
    (req: Request, res: Response<ApiSuccessResponse<UserProfileDto>>, next: NextFunction) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }
      res.json({
        success: true,
        data: mapUserToDto(req.auth.user, req.auth.subscription)
      });
    }
  );

  router.patch(
    "/me/preferences",
    validateBody(updatePreferencesSchema),
    async (
      req: Request,
      res: Response<ApiSuccessResponse<UserProfileDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const input = req.body as UpdatePreferencesInput;
        const updated = await updatePrefs(req.auth.userId, input);
        if (!updated) {
          next(AppError.notFound("User profile not found"));
          return;
        }
        res.json({
          success: true,
          data: updated
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
