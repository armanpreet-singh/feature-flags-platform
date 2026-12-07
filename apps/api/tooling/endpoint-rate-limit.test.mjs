import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { HttpException, InternalServerErrorException, UnauthorizedException } from "@nestjs/common";

// These checks intentionally inspect compiled Nest route metadata. The supported
// test:evaluation-api script runs db:generate and nest build immediately before
// invoking this file, so the test never reads a stale or missing dist tree.
import { BearerAuthGuard } from "../dist/auth/bearer-auth.guard.js";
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
  APPROVAL_REQUEST_READ_RATE_LIMIT,
  MANAGEMENT_RATE_LIMIT_WINDOW_MS,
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

test("management policies require a bearer-verified principal and endpoint decorators attach metadata", async () => {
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
  assert.throws(
    () => guard.canActivate(createContext({
      headers: {
        authorization: "Bearer attacker-controlled-token",
        "x-principal-subject": "forged-owner",
      },
    })),
    (error) => error instanceof UnauthorizedException && error.getStatus() === 401,
    "caller-controlled headers must not create a management rate-limit identity",
  );

  const verifiedRequest = {
    headers: { authorization: "Bearer signed-token" },
  };
  const bearerGuard = new BearerAuthGuard(async (token) => {
    assert.equal(token, "signed-token");
    return { subject: "verified-owner-subject" };
  });
  await bearerGuard.canActivate(createContext(verifiedRequest));
  assert.equal(verifiedRequest.principal.subject, "verified-owner-subject");
  assert.equal(guard.canActivate(createContext(verifiedRequest)), true);

  class Controller {
    handler() {}
  }
  const descriptor = Object.getOwnPropertyDescriptor(Controller.prototype, "handler");
  LimitEndpoint(policy)(Controller.prototype, "handler", descriptor);
  assert.deepEqual(Reflect.getMetadata(ENDPOINT_RATE_LIMIT_METADATA, descriptor.value), policy);
});

test("approval dashboard read routes enforce independent budgets through EndpointRateLimitGuard", () => {
  assert.equal(MANAGEMENT_RATE_LIMIT_WINDOW_MS, 60_000,
    "management endpoint policies retain the one-minute rate-limit window");

  const policies = [
    {
      name: "approval request inbox",
      actual: Reflect.getMetadata(ENDPOINT_RATE_LIMIT_METADATA, ApprovalsController.prototype.list),
      expected: APPROVAL_REQUEST_READ_RATE_LIMIT,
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

  assert.equal(
    new Set(policies.map(({ actual }) => actual?.scope)).size,
    policies.length,
    "each dashboard read must own an independent rate-limit scope",
  );
  for (const { name, actual, expected } of policies) {
    assert.deepEqual(actual, expected, name + " route must use its declared policy");
    assert.equal(actual.identity, "managementPrincipal",
      name + " route must key the limit by a verified principal");
    assert.equal(actual.maxRequests, 60, name + " route must retain the 60-request budget");
    assert.equal(actual.windowMs, MANAGEMENT_RATE_LIMIT_WINDOW_MS,
      name + " route must use the shared management window");
  }

  // Exercise the actual guard with the three route policies and one shared
  // limiter, rather than bypassing guard identity extraction with consumeScoped.
  const limiter = new EvaluationRateLimiter();
  const guards = policies.map(({ actual }) => new EndpointRateLimitGuard(
    { getAllAndOverride: () => actual },
    limiter,
  ));
  const contexts = guards.map(() => createContext({
    principal: { subject: "owner-subject" },
  }));
  const [inboxGuard, policyGuard, delegationsGuard] = guards;
  const [inboxContext, policyContext, delegationsContext] = contexts;

  for (let index = 0; index < APPROVAL_REQUEST_READ_RATE_LIMIT.maxRequests; index += 1) {
    assert.equal(inboxGuard.canActivate(inboxContext), true);
  }
  assert.throws(
    () => inboxGuard.canActivate(inboxContext),
    (error) => error instanceof HttpException && error.getStatus() === 429,
    "the inbox guard must reject request 61",
  );

  for (const [name, guard, context] of [
    ["policy", policyGuard, policyContext],
    ["delegations", delegationsGuard, delegationsContext],
  ]) {
    for (let index = 0; index < 60; index += 1) {
      assert.equal(
        guard.canActivate(context),
        true,
        "exhausting the inbox budget must not consume the " + name + " guard budget",
      );
    }
    assert.throws(
      () => guard.canActivate(context),
      (error) => error instanceof HttpException && error.getStatus() === 429,
      name + " guard must reject request 61",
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
