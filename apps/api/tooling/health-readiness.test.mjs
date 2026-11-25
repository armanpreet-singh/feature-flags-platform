import assert from "node:assert/strict";
import test from "node:test";
import { ServiceUnavailableException } from "@nestjs/common";

import { AppController } from "../dist/app.controller.js";

function readinessRequest(warnings = []) {
  return {
    log: {
      warn(message) {
        warnings.push(message);
      },
    },
  };
}

test("readiness returns success and briefly caches a successful database probe", async () => {
  let queryCount = 0;
  const controller = new AppController({
    $queryRaw: async () => {
      queryCount += 1;
      return [{ ready: 1 }];
    },
  });
  const request = readinessRequest();

  assert.deepEqual(await controller.getReadiness(request), { status: "ok" });
  assert.deepEqual(await controller.getReadiness(request), { status: "ok" });
  assert.equal(queryCount, 1);
});

test("readiness maps database failures to a generic HTTP 503 without leaking details", async () => {
  const sensitiveDatabaseError =
    "connect ECONNREFUSED db-private.internal:5432 user=feature_flags password=do-not-return";
  let queryCount = 0;
  const warnings = [];
  const controller = new AppController({
    $queryRaw: async () => {
      queryCount += 1;
      throw new Error(sensitiveDatabaseError);
    },
  });
  const request = readinessRequest(warnings);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    await assert.rejects(controller.getReadiness(request), (error) => {
      assert.ok(error instanceof ServiceUnavailableException);
      assert.equal(error.getStatus(), 503);
      assert.deepEqual(error.getResponse(), { status: "error" });
      assert.equal(
        JSON.stringify(error.getResponse()).includes(sensitiveDatabaseError),
        false,
      );
      return true;
    });
  }

  assert.equal(queryCount, 1, "short failure cache should avoid probe amplification");
  assert.deepEqual(warnings, ["Database readiness probe failed"]);
  assert.equal(JSON.stringify(warnings).includes(sensitiveDatabaseError), false);
});

test("a slow database probe times out and returns the same sanitized 503", async () => {
  let queryCount = 0;
  const controller = new AppController({
    $queryRaw: () => {
      queryCount += 1;
      return new Promise(() => {});
    },
  });
  const startedAt = Date.now();

  await assert.rejects(
    controller.getReadiness(readinessRequest()),
    (error) => {
      assert.ok(error instanceof ServiceUnavailableException);
      assert.equal(error.getStatus(), 503);
      assert.deepEqual(error.getResponse(), { status: "error" });
      return true;
    },
  );

  assert.ok(Date.now() - startedAt < 1_800, "probe should be bounded");
  assert.equal(queryCount, 1);
});

test("liveness remains healthy when the database dependency is unavailable", () => {
  let queryCount = 0;
  const controller = new AppController({
    $queryRaw: async () => {
      queryCount += 1;
      throw new Error("database unavailable");
    },
  });

  assert.deepEqual(controller.getHealth(), { status: "ok" });
  assert.equal(queryCount, 0);
});
