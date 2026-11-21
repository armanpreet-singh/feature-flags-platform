import assert from "node:assert/strict";
import test from "node:test";

import { BadRequestException } from "@nestjs/common";

import { EvaluationService } from "../dist/evaluation/evaluation.service.js";

const ENVIRONMENT_ID = "11111111-1111-4111-8111-111111111111";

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

  const result = await service.evaluate(ENVIRONMENT_ID, "checkout-v2");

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
});

test("returns a configured false state as CONFIGURED rather than treating it as missing", async () => {
  const { service } = createHarness({
    environmentConfigs: [{ enabled: false }],
  });

  assert.deepEqual(await service.evaluate(ENVIRONMENT_ID, "checkout-v2"), {
    flagKey: "checkout-v2",
    value: false,
    reason: "CONFIGURED",
  });
});

test("returns the common fail-closed default for an unknown or archived flag", async () => {
  const { service } = createHarness(null);

  assert.deepEqual(await service.evaluate(ENVIRONMENT_ID, "unknown-flag"), {
    flagKey: "unknown-flag",
    value: false,
    reason: "DEFAULT",
  });
});

test("returns the fail-closed default when an active flag has no environment configuration", async () => {
  const { service } = createHarness({
    environmentConfigs: [],
  });

  assert.deepEqual(await service.evaluate(ENVIRONMENT_ID, "late-environment"), {
    flagKey: "late-environment",
    value: false,
    reason: "DEFAULT",
  });
});

test("scopes lookup to an active environment under an active project", async () => {
  const { calls, service } = createHarness(null);

  await service.evaluate(ENVIRONMENT_ID, "checkout-v2");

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

test("rejects malformed flag keys before querying persistence", async () => {
  const { calls, service } = createHarness(null);

  await assert.rejects(
    () => service.evaluate(ENVIRONMENT_ID, "Checkout_V2"),
    (error) => {
      assert.ok(error instanceof BadRequestException);
      assert.equal(error.getStatus(), 400);
      return true;
    },
  );

  assert.equal(calls.length, 0);
});

test("does not turn database failures into default false evaluations", async () => {
  const databaseError = new Error("database unavailable");
  const { service } = createHarness(() => {
    throw databaseError;
  });

  await assert.rejects(
    () => service.evaluate(ENVIRONMENT_ID, "checkout-v2"),
    (error) => error === databaseError,
  );
});
