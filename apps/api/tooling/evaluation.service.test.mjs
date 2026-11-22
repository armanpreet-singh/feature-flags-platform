import assert from "node:assert/strict";
import test from "node:test";

import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";

import { EvaluationService } from "../dist/evaluation/evaluation.service.js";

const ENVIRONMENT_ID = "11111111-1111-4111-8111-111111111111";
const SECOND_ENVIRONMENT_ID = "22222222-2222-4222-8222-222222222222";
const FLAG_ID = "00000000-0000-4000-8000-000000000001";
const evaluationRequest = (flagKey = "checkout-v2", userId = "user-123") => ({
  flagKey,
  context: {
    userId,
    attributes: { plan: "pro", beta: true },
  },
});

const emptyTargeting = { rules: [], segments: [] };

function createHarness(result) {
  const calls = [];
  const prisma = {
    featureFlag: {
      async findFirst(args) {
        calls.push(args);
        const resolved = typeof result === "function" ? await result(args) : result;
        if (!resolved) return resolved;
        return {
          ...resolved,
          environmentConfigs: resolved.environmentConfigs?.map((configuration) => ({
            targeting: emptyTargeting,
            ...configuration,
          })),
        };
      },
    },
  };

  return {
    calls,
    service: new EvaluationService(prisma),
  };
}

test("returns configured true at the default 100% allocation", async () => {
  const { calls, service } = createHarness({
    id: FLAG_ID,
    environmentConfigs: [{ enabled: true, rolloutPercentage: 100 }],
  });

  const result = await service.evaluate(ENVIRONMENT_ID, evaluationRequest());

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
  assert.deepEqual(calls[0].select, {
    id: true,
    environmentConfigs: {
      where: {
        environmentId: ENVIRONMENT_ID,
        environment: { is: { archivedAt: null } },
      },
      select: { enabled: true, rolloutPercentage: true, targeting: true },
      take: 1,
    },
  });
  assert.equal(JSON.stringify(calls[0]).includes("user-123"), false);
  assert.equal(JSON.stringify(calls[0]).includes("plan"), false);
});

test("returns the same configured result for repeated requests when allocation is 100%", async () => {
  const { service } = createHarness({
    id: FLAG_ID,
    environmentConfigs: [{ enabled: true, rolloutPercentage: 100 }],
  });
  const first = await service.evaluate(ENVIRONMENT_ID, evaluationRequest());
  const repeated = await service.evaluate(ENVIRONMENT_ID, evaluationRequest());
  const otherContext = await service.evaluate(
    ENVIRONMENT_ID,
    evaluationRequest("checkout-v2", "different-user"),
  );

  assert.deepEqual(repeated, first);
  assert.deepEqual(otherContext, first);
});

test("applies integer percentage thresholds to the stable user bucket", async () => {
  // ROLL-001 vector: this flag/user pair has bucket 5207.
  const evaluateAt = async (rolloutPercentage) => {
    const { service } = createHarness({
      id: FLAG_ID,
      environmentConfigs: [{ enabled: true, rolloutPercentage }],
    });
    return service.evaluate(ENVIRONMENT_ID, evaluationRequest());
  };

  assert.deepEqual(await evaluateAt(52), {
    flagKey: "checkout-v2",
    value: false,
    reason: "ROLLOUT",
  });
  assert.deepEqual(await evaluateAt(53), {
    flagKey: "checkout-v2",
    value: true,
    reason: "ROLLOUT",
  });
  assert.deepEqual(await evaluateAt(0), {
    flagKey: "checkout-v2",
    value: false,
    reason: "ROLLOUT",
  });
  assert.deepEqual(await evaluateAt(100), {
    flagKey: "checkout-v2",
    value: true,
    reason: "CONFIGURED",
  });
});

test("uses the same flag/user bucket across different evaluation environments", async () => {
  const { calls, service } = createHarness({
    id: FLAG_ID,
    environmentConfigs: [{ enabled: true, rolloutPercentage: 53 }],
  });

  const first = await service.evaluate(ENVIRONMENT_ID, evaluationRequest());
  const second = await service.evaluate(SECOND_ENVIRONMENT_ID, evaluationRequest());

  assert.deepEqual(first, second);
  assert.equal(first.value, true);
  assert.equal(calls[0].select.environmentConfigs.where.environmentId, ENVIRONMENT_ID);
  assert.equal(calls[1].select.environmentConfigs.where.environmentId, SECOND_ENVIRONMENT_ID);
});

test("an explicitly disabled configuration overrides a nonzero rollout percentage", async () => {
  const { service } = createHarness({
    id: FLAG_ID,
    environmentConfigs: [{ enabled: false, rolloutPercentage: 100 }],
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
    id: FLAG_ID,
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
  const { service } = createHarness(() => {
    throw new Error("database unavailable");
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

const paidCustomerTargeting = {
  rules: [
    {
      conditions: [{ segment: "paid-customers" }],
      match: "all",
      value: true,
    },
  ],
  segments: [
    {
      key: "paid-customers",
      match: "all",
      conditions: [
        { attribute: "plan", operator: "equals", value: "pro" },
      ],
    },
  ],
};

test("a matching targeting rule takes precedence over a zero-percent rollout", async () => {
  const { calls, service } = createHarness({
    id: FLAG_ID,
    environmentConfigs: [{
      enabled: true,
      rolloutPercentage: 0,
      targeting: paidCustomerTargeting,
    }],
  });

  assert.deepEqual(
    await service.evaluate(ENVIRONMENT_ID, evaluationRequest()),
    { flagKey: "checkout-v2", value: true, reason: "TARGETING" },
  );
  assert.equal(calls[0].select.environmentConfigs.select.targeting, true);
});

test("first matching targeting false result overrides later matches and the rollout fallback", async () => {
  const targeting = {
    rules: [
      {
        conditions: [{ attribute: "plan", operator: "equals", value: "pro" }],
        match: "all",
        value: false,
      },
      {
        conditions: [{ attribute: "plan", operator: "in", value: ["pro"] }],
        match: "any",
        value: true,
      },
    ],
    segments: [],
  };
  const { service } = createHarness({
    id: FLAG_ID,
    environmentConfigs: [{
      enabled: true,
      rolloutPercentage: 100,
      targeting,
    }],
  });

  assert.deepEqual(
    await service.evaluate(ENVIRONMENT_ID, evaluationRequest()),
    { flagKey: "checkout-v2", value: false, reason: "TARGETING" },
  );
});

test("an unmatched targeting set falls through to percentage rollout", async () => {
  const targeting = {
    rules: [
      {
        conditions: [{ attribute: "plan", operator: "equals", value: "enterprise" }],
        match: "all",
        value: true,
      },
    ],
    segments: [],
  };
  const { service } = createHarness({
    id: FLAG_ID,
    environmentConfigs: [{
      enabled: true,
      rolloutPercentage: 53,
      targeting,
    }],
  });

  assert.deepEqual(
    await service.evaluate(ENVIRONMENT_ID, evaluationRequest()),
    { flagKey: "checkout-v2", value: true, reason: "ROLLOUT" },
  );
});

test("an enabled false switch overrides a matching targeting rule", async () => {
  const { service } = createHarness({
    id: FLAG_ID,
    environmentConfigs: [{
      enabled: false,
      rolloutPercentage: 100,
      targeting: paidCustomerTargeting,
    }],
  });

  assert.deepEqual(
    await service.evaluate(ENVIRONMENT_ID, evaluationRequest()),
    { flagKey: "checkout-v2", value: false, reason: "CONFIGURED" },
  );
});

test("an invalid persisted targeting document fails closed", async () => {
  const { service } = createHarness({
    id: FLAG_ID,
    environmentConfigs: [{
      enabled: true,
      rolloutPercentage: 100,
      targeting: {
        rules: [{
          conditions: [{ segment: "missing-segment" }],
          match: "all",
          value: true,
        }],
        segments: [],
      },
    }],
  });

  assert.deepEqual(
    await service.evaluate(ENVIRONMENT_ID, evaluationRequest()),
    { flagKey: "checkout-v2", value: false, reason: "DEFAULT" },
  );
});

