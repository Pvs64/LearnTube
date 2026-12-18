import type { ApiErrorResponse } from "@learntube/shared";
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors";
import { logger } from "../lib/logger";
import { captureExceptionWithSentry } from "../lib/sentry";

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(AppError.notFound(`Route ${req.method} ${req.originalUrl} not found`));
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response<ApiErrorResponse>,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {})
      }
    });
    return;
  }

  const message = err instanceof Error ? err.message : "Unexpected internal server error";
  captureExceptionWithSentry(err, {
    method: req.method,
    path: req.originalUrl,
    userId: req.auth?.userId
  });
  logger.error("Unhandled API error", {
    method: req.method,
    path: req.originalUrl,
    message
  });

  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred"
    }
  });
}
