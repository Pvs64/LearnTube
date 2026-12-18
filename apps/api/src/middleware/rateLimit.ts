import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors";

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix?: string;
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

/**
 * In-memory fixed-window rate limiter keyed by authenticated user ID or client IP.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, BucketEntry>();
  const prefix = options.keyPrefix ?? "global";

  // Periodically prune expired buckets to keep memory bounded.
  const pruneInterval = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets.entries()) {
      if (entry.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, Math.max(30_000, options.windowMs));
  pruneInterval.unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const identity = req.auth?.userId ?? req.ip ?? "anonymous";
    const key = `${prefix}:${identity}`;

    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, options.maxRequests - entry.count);
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    res.setHeader("X-RateLimit-Limit", String(options.maxRequests));
    res.setHeader("X-RateLimit-Remaining", String(remaining));

    if (entry.count > options.maxRequests) {
      res.setHeader("Retry-After", String(retryAfterSeconds));
      next(
        new AppError(
          429,
          "RATE_LIMIT_EXCEEDED",
          `Too many requests. Please retry after ${retryAfterSeconds}s.`
        )
      );
      return;
    }

    next();
  };
}
