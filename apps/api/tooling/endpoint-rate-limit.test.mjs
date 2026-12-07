import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { HttpException, InternalServerErrorException, UnauthorizedException } from "@nestjs/common";

import { ApprovalDelegationsController } from "../dist/approvals/approval-delegations.controller.js";
import { ApprovalsController } from "../dist/approvals/approvals.controller.js";
import {
  EndpointRateLimitGuard,
  ENDPOINT_RATE_LIMIT_METADATA,
  LimitEndpoint,
} from "../dist/rate-limit/endpoint-rate-limit.guard.js";
import {
  APPROVAL_DELEGATION_READ_RATE_LIMIT,
  APPROVAL_POLICY_READ_RATE_LIMIT,
  APPROVAL_READ_RATE_LIMIT,
} from "../dist/rate-limit/policies.js";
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

test("approval dashboard read routes use separate 60-request per-minute budgets", () => {
  const policies = [
    {
      name: "approval request inbox",
      actual: Reflect.getMetadata(ENDPOINT_RATE_LIMIT_METADATA, ApprovalsController.prototype.list),
      expected: APPROVAL_READ_RATE_LIMIT,
    },
    {
      name: "approval policy",
      actual: Reflect.getMetadata(ENDPOINT_RATE_LIMIT_METADATA, ApprovalsController.prototype.getPolicy),
      expected: APPROVAL_POLICY_READ_RATE_LIMIT,
    },
    {
      name: "approval delegations",
      actual: Reflect.getMetadata(ENDPOINT_RATE_LIMIT_METADATA, ApprovalDelegationsController.prototype.list),
      expected: APPROVAL_DELEGATION_READ_RATE_LIMIT,
    },
  ];

  const scopes = new Set(policies.map(({ actual }) => actual?.scope));
  assert.equal(scopes.size, policies.length, "each dashboard read must own an independent rate-limit scope");
  for (const { name, actual, expected } of policies) {
    assert.deepEqual(actual, expected, name + " route must use its declared policy");
    assert.equal(actual.identity, "managementPrincipal", name + " route must key the limit by a verified principal");
    assert.equal(actual.maxRequests, 60, name + " route must retain the 60-request budget");
    assert.equal(actual.windowMs, 60_000, name + " route must retain the one-minute window");
  }

  const limiter = new EvaluationRateLimiter();
  const identity = "owner-subject-hash";
  const [inbox, policy, delegations] = policies.map(({ actual }) => actual);
  for (let index = 0; index < inbox.maxRequests; index += 1) {
    assert.equal(
      limiter.consumeScoped(inbox.scope, identity, inbox.maxRequests, inbox.windowMs, 1_000).allowed,
      true,
    );
  }
  assert.equal(
    limiter.consumeScoped(inbox.scope, identity, inbox.maxRequests, inbox.windowMs, 1_000).allowed,
    false,
    "the inbox must still reject request 61",
  );

  for (const [name, actual] of [["policy", policy], ["delegations", delegations]]) {
    assert.equal(
      limiter.consumeScoped(actual.scope, identity, actual.maxRequests, actual.windowMs, 1_000).allowed,
      true,
      "exhausting the inbox budget must not consume the " + name + " budget",
    );
    for (let index = 1; index < actual.maxRequests; index += 1) {
      assert.equal(
        limiter.consumeScoped(actual.scope, identity, actual.maxRequests, actual.windowMs, 1_000).allowed,
        true,
        name + " route must accept requests within its budget",
      );
    }
    assert.equal(
      limiter.consumeScoped(actual.scope, identity, actual.maxRequests, actual.windowMs, 1_000).allowed,
      false,
      name + " route must still reject request 61",
    );
  }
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
