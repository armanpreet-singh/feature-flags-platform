import { Injectable } from "@nestjs/common";

export const EVALUATION_RATE_LIMIT_SCOPE = "evaluation";
export const EVALUATION_RATE_LIMIT_MAX_REQUESTS = 60;
export const EVALUATION_RATE_LIMIT_WINDOW_MS = 60_000;
export const MAX_TRACKED_RATE_LIMIT_BUCKETS = 10_000;

interface RateLimitBucket {
  readonly windowStartedAt: number;
  readonly windowMs: number;
  readonly maxRequests: number;
  requests: number;
}

export interface EvaluationRateLimitDecision {
  readonly allowed: boolean;
  readonly retryAfterSeconds: number;
}

/**
 * Bounded process-local fixed-window limiter shared by endpoint policies.
 * Callers supply a non-secret identity (credential digest or hash of a
 * verified management subject). Endpoint scope separates individual budgets.
 */
@Injectable()
export class EvaluationRateLimiter {
  private readonly buckets = new Map<string, RateLimitBucket>();

  consume(key: string, now = Date.now()): EvaluationRateLimitDecision {
    return this.consumeScoped(
      EVALUATION_RATE_LIMIT_SCOPE,
      key,
      EVALUATION_RATE_LIMIT_MAX_REQUESTS,
      EVALUATION_RATE_LIMIT_WINDOW_MS,
      now,
    );
  }

  consumeScoped(
    scope: string,
    key: string,
    maxRequests: number,
    windowMs: number,
    now = Date.now(),
  ): EvaluationRateLimitDecision {
    if (
      typeof scope !== "string" || scope.length === 0 || scope.length > 128 ||
      typeof key !== "string" || key.length === 0 || key.length > 256 ||
      !Number.isSafeInteger(maxRequests) || maxRequests < 1 ||
      !Number.isSafeInteger(windowMs) || windowMs < 1 ||
      !Number.isFinite(now)
    ) {
      throw new TypeError("A valid rate-limit scope, key, policy and timestamp are required.");
    }

    const bucketKey = scope + "\0" + key;
    let bucket = this.buckets.get(bucketKey);
    if (bucket && (now < bucket.windowStartedAt || now - bucket.windowStartedAt >= bucket.windowMs)) {
      this.buckets.delete(bucketKey);
      bucket = undefined;
    }

    if (!bucket) {
      if (this.buckets.size >= MAX_TRACKED_RATE_LIMIT_BUCKETS) this.pruneExpired(now);
      if (this.buckets.size >= MAX_TRACKED_RATE_LIMIT_BUCKETS) {
        return { allowed: false, retryAfterSeconds: Math.ceil(windowMs / 1_000) };
      }
      bucket = { windowStartedAt: now, windowMs, maxRequests, requests: 0 };
      this.buckets.set(bucketKey, bucket);
    }

    if (bucket.requests >= bucket.maxRequests) {
      const remainingMs = bucket.windowStartedAt + bucket.windowMs - now;
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1_000)) };
    }
    bucket.requests += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  private pruneExpired(now: number): void {
    for (const [key, bucket] of this.buckets) {
      if (now < bucket.windowStartedAt || now - bucket.windowStartedAt >= bucket.windowMs) {
        this.buckets.delete(key);
      }
    }
  }
}
