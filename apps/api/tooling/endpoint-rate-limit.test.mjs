import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { HttpException, InternalServerErrorException, UnauthorizedException } from "@nestjs/common";

import {
  EndpointRateLimitGuard,
  ENDPOINT_RATE_LIMIT_METADATA,
  LimitEndpoint,
} from "../dist/rate-limit/endpoint-rate-limit.guard.js";
import {
  EVALUATION_RATE_LIMIT_WINDOW_MS,
  MAX_TRACKED_RATE_LIMIT_BUCKETS,
  EvaluationRateLimiter,
} from "../dist/evaluation/evaluation-rate-limiter.js";

test("endpoint buckets isolate both endpoint scope and authenticated identity", () => {
  const limiter = new EvaluationRateLimiter();
  for (let index = 0; index < 2; index += 1) {
    assert.equal(limiter.consumeScoped("analytics-ingestion", "credential-a", 2, 60_000, 1_000).allowed, true);
  }
  assert.equal(limiter.consumeScoped("analytics-ingestion", "credential-a", 2, 60_000, 1_000).allowed, false);
  assert.equal(limiter.consumeScoped("evaluation-stream-open", "credential-a", 1, 60_000, 1_000).allowed, true);
  assert.equal(limiter.consumeScoped("analytics-ingestion", "credential-b", 2, 60_000, 1_000).allowed, true);
  assert.equal(limiter.consumeScoped("analytics-ingestion", "credential-a", 2, 60_000, 61_000).allowed, true);
});

function createContext(request, headers = {}) {
  const handler = function handler() {};
  return {
    getHandler: () => handler,
    getClass: () => class TestController {},
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({
        header(name, value) {
          headers[name.toLowerCase()] = value;
          return this;
        },
      }),
    }),
  };
}

test("management principal policies return 429 and Retry-After after their independent budget", () => {
  const policy = {
    scope: "management-credential-issue",
    identity: "managementPrincipal",
    maxRequests: 2,
    windowMs: EVALUATION_RATE_LIMIT_WINDOW_MS,
  };
  const reflector = { getAllAndOverride: () => policy };
  const guard = new EndpointRateLimitGuard(reflector, new EvaluationRateLimiter());
  const headers = {};
  const context = createContext({ principal: { subject: "user-a" } }, headers);

  assert.equal(guard.canActivate(context), true);
  assert.equal(guard.canActivate(context), true);
  assert.throws(
    () => guard.canActivate(context),
    (error) => error instanceof HttpException && error.getStatus() === 429,
  );
  assert.equal(headers["retry-after"], "60");
  assert.equal(guard.canActivate(createContext({ principal: { subject: "user-b" } })), true);
});

test("credential-scoped endpoint policies require a digest attached by the credential guard", () => {
  const policy = {
    scope: "analytics-ingestion",
    identity: "evaluationCredential",
    maxRequests: 1,
    windowMs: 60_000,
  };
  const guard = new EndpointRateLimitGuard(
    { getAllAndOverride: () => policy },
    new EvaluationRateLimiter(),
  );
  assert.throws(
    () => guard.canActivate(createContext({})),
    (error) => error instanceof InternalServerErrorException && error.getStatus() === 500,
  );
  assert.equal(guard.canActivate(createContext({ evaluationCredentialRateLimitKey: "sha256-digest" })), true);
  assert.throws(
    () => guard.canActivate(createContext({ evaluationCredentialRateLimitKey: "sha256-digest" })),
    (error) => error instanceof HttpException && error.getStatus() === 429,
  );
});

test("management policies require a verified principal and endpoint decorators attach metadata", () => {
  const policy = {
    scope: "audit-events-read",
    identity: "managementPrincipal",
    maxRequests: 60,
    windowMs: 60_000,
  };
  const guard = new EndpointRateLimitGuard(
    { getAllAndOverride: () => policy },
    new EvaluationRateLimiter(),
  );
  assert.throws(
    () => guard.canActivate(createContext({})),
    (error) => error instanceof UnauthorizedException && error.getStatus() === 401,
  );

  class Controller {
    handler() {}
  }
  const descriptor = Object.getOwnPropertyDescriptor(Controller.prototype, "handler");
  LimitEndpoint(policy)(Controller.prototype, "handler", descriptor);
  assert.deepEqual(Reflect.getMetadata(ENDPOINT_RATE_LIMIT_METADATA, descriptor.value), policy);
});

test("keeps endpoint identity buckets bounded and prunes expired entries under pressure", () => {
  const limiter = new EvaluationRateLimiter();
  for (let index = 0; index < MAX_TRACKED_RATE_LIMIT_BUCKETS; index += 1) {
    assert.equal(
      limiter.consumeScoped("bounded", "identity-" + index, 1, 60_000, 1_000).allowed,
      true,
    );
  }
  assert.deepEqual(
    limiter.consumeScoped("bounded", "overflow", 1, 60_000, 1_000),
    { allowed: false, retryAfterSeconds: 60 },
  );
  assert.equal(
    limiter.consumeScoped("bounded", "after-expiry", 1, 60_000, 61_000).allowed,
    true,
  );
});
