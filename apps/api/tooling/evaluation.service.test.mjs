import assert from "node:assert/strict";
import test from "node:test";

import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";

import { EvaluationService } from "../dist/evaluation/evaluation.service.js";

const ENVIRONMENT_ID = "11111111-1111-4111-8111-111111111111";
const evaluationRequest = (flagKey = "checkout-v2") => ({
  flagKey,
  context: {
    userId: "user-42",
    attributes: { plan: "pro", beta: true },
  },
});

function createHarness(result) {
  const calls = [];
  const prisma = {
    featureFlag: {
      async findFirst(args) {
        calls.push(args);
        if (typeof result === "function") return result(args);
        return result;
      },
    },
  };

  return {
    calls,
    service: new EvaluationService(prisma),
  };
}

test("returns the configured enabled state for the requested active environment", async () => {
  const { calls, service } = createHarness({
    environmentConfigs: [{ enabled: true }],
  });

  const result = await service.evaluate(
    ENVIRONMENT_ID,
    evaluationRequest(),
  );

  assert.deepEqual(result, {
    flagKey: "checkout-v2",
    value: true,
    reason: "CONFIGURED",
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].where, {
    key: "checkout-v2",
    archivedAt: null,
    project: {
      is: {
        archivedAt: null,
        environments: {
          some: {
            id: ENVIRONMENT_ID,
            archivedAt: null,
          },
        },
      },
    },
  });
  assert.deepEqual(calls[0].select.environmentConfigs, {
    where: {
      environmentId: ENVIRONMENT_ID,
      environment: {
        is: {
          archivedAt: null,
        },
      },
    },
    select: { enabled: true },
    take: 1,
  });
  assert.equal(JSON.stringify(calls[0]).includes("user-42"), false);
  assert.equal(JSON.stringify(calls[0]).includes("plan"), false);
});

test("returns the same Boolean result for repeated requests independent of unused context", async () => {
  const { service } = createHarness({
    environmentConfigs: [{ enabled: true }],
  });
  const first = await service.evaluate(ENVIRONMENT_ID, evaluationRequest());
  const repeated = await service.evaluate(ENVIRONMENT_ID, evaluationRequest());
  const otherContext = await service.evaluate(ENVIRONMENT_ID, {
    ...evaluationRequest(),
    context: { userId: "different-user", attributes: { plan: "free" } },
  });

  assert.deepEqual(repeated, first);
  assert.deepEqual(otherContext, first);
});

test("returns a configured false state as CONFIGURED rather than treating it as missing", async () => {
  const { service } = createHarness({
    environmentConfigs: [{ enabled: false }],
  });

  assert.deepEqual(
    await service.evaluate(ENVIRONMENT_ID, evaluationRequest()),
    {
      flagKey: "checkout-v2",
      value: false,
      reason: "CONFIGURED",
    },
  );
});

test("returns the common fail-closed default for an unknown or archived flag", async () => {
  const { service } = createHarness(null);

  assert.deepEqual(
    await service.evaluate(ENVIRONMENT_ID, evaluationRequest("unknown-flag")),
    {
      flagKey: "unknown-flag",
      value: false,
      reason: "DEFAULT",
    },
  );
});

test("returns the fail-closed default when an active flag has no environment configuration", async () => {
  const { service } = createHarness({
    environmentConfigs: [],
  });

  assert.deepEqual(
    await service.evaluate(ENVIRONMENT_ID, evaluationRequest("late-environment")),
    {
      flagKey: "late-environment",
      value: false,
      reason: "DEFAULT",
    },
  );
});

test("scopes lookup to an active environment under an active project", async () => {
  const { calls, service } = createHarness(null);

  await service.evaluate(ENVIRONMENT_ID, evaluationRequest());

  const where = calls[0].where;
  assert.equal(where.archivedAt, null);
  assert.equal(where.project.is.archivedAt, null);
  assert.deepEqual(where.project.is.environments.some, {
    id: ENVIRONMENT_ID,
    archivedAt: null,
  });
  assert.equal(
    calls[0].select.environmentConfigs.where.environment.is.archivedAt,
    null,
  );
});

test("rejects malformed evaluation requests before querying persistence", async () => {
  const { calls, service } = createHarness(null);

  const invalidRequests = [
    { flagKey: "Checkout_V2", context: { userId: "user-42" } },
    { flagKey: "checkout-v2" },
    { flagKey: "checkout-v2", context: { userId: " " } },
    {
      flagKey: "checkout-v2",
      context: { userId: "user-42", attributes: { nested: { value: true } } },
    },
    {
      flagKey: "checkout-v2",
      context: { userId: "user-42" },
      environmentId: ENVIRONMENT_ID,
    },
  ];

  for (const input of invalidRequests) {
    await assert.rejects(
      () => service.evaluate(ENVIRONMENT_ID, input),
      (error) => {
        assert.ok(error instanceof BadRequestException);
        assert.equal(error.getStatus(), 400);
        return true;
      },
    );
  }

  assert.equal(calls.length, 0);
});

test("does not turn database failures into default false evaluations", async () => {
  const databaseError = new Error("database unavailable");
  const { service } = createHarness(() => {
    throw databaseError;
  });

  await assert.rejects(
    () => service.evaluate(ENVIRONMENT_ID, evaluationRequest()),
    (error) => {
      assert.ok(error instanceof ServiceUnavailableException);
      assert.equal(error.getStatus(), 503);
      assert.equal(error.message.includes("database unavailable"), false);
      return true;
    },
  );
});
