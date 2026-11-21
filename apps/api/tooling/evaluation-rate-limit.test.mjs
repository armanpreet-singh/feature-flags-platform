import assert from "node:assert/strict";
import test from "node:test";
import {
  InternalServerErrorException,
  TooManyRequestsException,
} from "@nestjs/common";

import {
  EVALUATION_RATE_LIMIT_MAX_REQUESTS,
  EVALUATION_RATE_LIMIT_WINDOW_MS,
  EvaluationRateLimiter,
} from "../dist/evaluation/evaluation-rate-limiter.js";
import { EvaluationRateLimitGuard } from "../dist/evaluation/evaluation-rate-limit.guard.js";

test("allows the configured per-credential request budget and returns an exact retry window", () => {
  const limiter = new EvaluationRateLimiter();
  const startedAt = 1_000;

  for (let index = 0; index < EVALUATION_RATE_LIMIT_MAX_REQUESTS; index += 1) {
    assert.deepEqual(limiter.consume("credential-a", startedAt), {
      allowed: true,
      retryAfterSeconds: 0,
    });
  }

  assert.deepEqual(limiter.consume("credential-a", startedAt), {
    allowed: false,
    retryAfterSeconds: EVALUATION_RATE_LIMIT_WINDOW_MS / 1_000,
  });
});

test("isolates credentials and resets the fixed window at its boundary", () => {
  const limiter = new EvaluationRateLimiter();
  const startedAt = 5_000;

  for (let index = 0; index < EVALUATION_RATE_LIMIT_MAX_REQUESTS; index += 1) {
    assert.equal(limiter.consume("credential-a", startedAt).allowed, true);
  }

  assert.equal(limiter.consume("credential-b", startedAt).allowed, true);
  assert.equal(
    limiter.consume("credential-a", startedAt + EVALUATION_RATE_LIMIT_WINDOW_MS).allowed,
    true,
  );
});

test("returns HTTP 429 with Retry-After after a validated credential exceeds its budget", async () => {
  const limiter = new EvaluationRateLimiter();
  const credentialKey = "sha256-digest";
  for (let index = 0; index < EVALUATION_RATE_LIMIT_MAX_REQUESTS; index += 1) {
    limiter.consume(credentialKey, 10_000);
  }

  const headers = {};
  const request = { evaluationCredentialRateLimitKey: credentialKey };
  const response = {
    header(name, value) {
      headers[name.toLowerCase()] = value;
      return this;
    },
  };
  const context = {
    switchToHttp() {
      return {
        getRequest: () => request,
        getResponse: () => response,
      };
    },
  };
  const guard = new EvaluationRateLimitGuard(limiter);

  await assert.rejects(
    () => guard.canActivate(context),
    (error) => {
      assert.ok(error instanceof TooManyRequestsException);
      assert.equal(error.getStatus(), 429);
      return true;
    },
  );
  assert.equal(headers["retry-after"], "60");
});

test("fails closed when the credential guard did not attach a rate-limit key", async () => {
  const guard = new EvaluationRateLimitGuard(new EvaluationRateLimiter());
  const context = {
    switchToHttp() {
      return { getRequest: () => ({}) };
    },
  };

  await assert.rejects(
    () => guard.canActivate(context),
    (error) =>
      error instanceof InternalServerErrorException &&
      error.getStatus() === 500,
  );
});
