import { ApiError } from "@/lib/api";

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

/**
 * Tiny fixed-window limiter. In production this lives in Redis (the PRD's
 * caching layer); in-process is enough for a single-node demo and keeps the
 * security behaviour testable.
 */
export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
    throw new ApiError(429, "RATE_LIMITED", `Too many requests. Retry in ${retryAfter}s.`);
  }
}

export function resetRateLimits() {
  buckets.clear();
}
