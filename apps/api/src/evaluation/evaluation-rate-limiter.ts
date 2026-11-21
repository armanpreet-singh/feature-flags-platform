import { Injectable } from "@nestjs/common";

export const EVALUATION_RATE_LIMIT_MAX_REQUESTS = 60;
export const EVALUATION_RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_TRACKED_CREDENTIALS = 10_000;

interface RateLimitBucket {
  readonly windowStartedAt: number;
  requests: number;
}

export interface EvaluationRateLimitDecision {
  readonly allowed: boolean;
  readonly retryAfterSeconds: number;
}

/**
 * Process-local fixed-window limiter keyed by the SHA-256 digest of a valid
 * evaluation credential. The map is bounded to prevent credential churn from
 * creating unbounded process memory growth.
 */
@Injectable()
export class EvaluationRateLimiter {
  private readonly buckets = new Map<string, RateLimitBucket>();

  consume(key: string, now = Date.now()): EvaluationRateLimitDecision {
    if (key.length === 0 || !Number.isFinite(now)) {
      throw new TypeError("A credential key and finite timestamp are required.");
    }

    let bucket = this.buckets.get(key);
    if (
      bucket &&
      (now < bucket.windowStartedAt ||
        now - bucket.windowStartedAt >= EVALUATION_RATE_LIMIT_WINDOW_MS)
    ) {
      this.buckets.delete(key);
      bucket = undefined;
    }

    if (!bucket) {
      if (this.buckets.size >= MAX_TRACKED_CREDENTIALS) {
        this.pruneExpired(now);
      }
      if (this.buckets.size >= MAX_TRACKED_CREDENTIALS) {
        return {
          allowed: false,
          retryAfterSeconds: Math.ceil(EVALUATION_RATE_LIMIT_WINDOW_MS / 1000),
        };
      }
      bucket = { windowStartedAt: now, requests: 0 };
      this.buckets.set(key, bucket);
    }

    if (bucket.requests >= EVALUATION_RATE_LIMIT_MAX_REQUESTS) {
      const remainingMs =
        bucket.windowStartedAt +
        EVALUATION_RATE_LIMIT_WINDOW_MS -
        now;
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
      };
    }

    bucket.requests += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  private pruneExpired(now: number): void {
    for (const [key, bucket] of this.buckets) {
      if (
        now < bucket.windowStartedAt ||
        now - bucket.windowStartedAt >= EVALUATION_RATE_LIMIT_WINDOW_MS
      ) {
        this.buckets.delete(key);
      }
    }
  }
}
