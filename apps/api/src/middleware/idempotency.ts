import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors";

/**
 * Prevents accidental duplicate concurrent submissions for the same user, endpoint,
 * and payload (or explicit `Idempotency-Key` header) within a short window.
 */
export function createDuplicateRequestGuard(lockTtlMs = 4000) {
  const inFlightKeys = new Map<string, number>();

  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method !== "POST" && req.method !== "PATCH") {
      next();
      return;
    }

    const now = Date.now();
    for (const [k, expiresAt] of inFlightKeys.entries()) {
      if (expiresAt <= now) inFlightKeys.delete(k);
    }

    const userId = req.auth?.userId ?? req.ip ?? "anon";
    const explicitKey = req.header("idempotency-key");
    const bodyHash = explicitKey
      ? explicitKey.trim()
      : createHash("sha256")
          .update(JSON.stringify(req.body ?? {}))
          .digest("hex")
          .slice(0, 16);

    const lockKey = `${userId}:${req.method}:${req.baseUrl}${req.path}:${bodyHash}`;
    const existingExpiry = inFlightKeys.get(lockKey);
    if (existingExpiry && existingExpiry > now) {
      next(
        new AppError(
          409,
          "DUPLICATE_REQUEST",
          "An identical request is already being processed. Please wait."
        )
      );
      return;
    }

    inFlightKeys.set(lockKey, now + lockTtlMs);
    res.on("finish", () => {
      inFlightKeys.delete(lockKey);
    });
    next();
  };
}
