import type { NextFunction, Request, Response } from "express";
import type { ZodSchema } from "zod";
import { AppError } from "../lib/errors";

/**
 * Validates `req.body` against the given Zod schema and replaces it with parsed output.
 */
export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(
        AppError.badRequest(
          "Request body validation failed",
          result.error.flatten().fieldErrors
        )
      );
      return;
    }
    req.body = result.data;
    next();
  };
}
