import assert from "node:assert/strict";
import test from "node:test";
import { ServiceUnavailableException } from "@nestjs/common";

import { AppController } from "../dist/app.controller.js";

test("readiness returns success when the database probe succeeds", async () => {
  let queryCount = 0;
  const controller = new AppController({
    $queryRaw: async () => {
      queryCount += 1;
      return [{ ready: 1 }];
    },
  });

  assert.deepEqual(await controller.getReadiness(), { status: "ok" });
  assert.equal(queryCount, 1);
});

test("readiness maps database failures to a generic HTTP 503 without leaking details", async () => {
  const sensitiveDatabaseError =
    "connect ECONNREFUSED db-private.internal:5432 user=feature_flags password=do-not-return";
  const controller = new AppController({
    $queryRaw: async () => {
      throw new Error(sensitiveDatabaseError);
    },
  });

  await assert.rejects(controller.getReadiness(), (error) => {
    assert.ok(error instanceof ServiceUnavailableException);
    assert.equal(error.getStatus(), 503);
    assert.deepEqual(error.getResponse(), { status: "error" });
    assert.equal(
      JSON.stringify(error.getResponse()).includes(sensitiveDatabaseError),
      false,
    );
    return true;
  });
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
