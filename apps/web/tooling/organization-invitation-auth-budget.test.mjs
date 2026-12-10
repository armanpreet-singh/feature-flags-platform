import assert from "node:assert/strict";
import test from "node:test";

import {
  createResendAuthOperationRunner,
  ResendAuthCapacityError,
  ResendAuthTimeoutError,
} from "../lib/organization-invitation-auth-budget.mjs";

test("timed-out auth operations keep their bounded slots until the underlying work settles", async () => {
  const runner = createResendAuthOperationRunner({
    maxOutstanding: 2,
    timeoutMs: 5,
  });
  let releaseFirst;
  let releaseSecond;
  const firstWork = new Promise((resolve) => {
    releaseFirst = resolve;
  });
  const secondWork = new Promise((resolve) => {
    releaseSecond = resolve;
  });

  const first = runner.run(() => firstWork, "session lookup");
  const second = runner.run(() => secondWork, "permission check");
  await Promise.all([
    assert.rejects(first, ResendAuthTimeoutError),
    assert.rejects(second, ResendAuthTimeoutError),
  ]);

  assert.equal(runner.outstanding, 2);
  const saturatedSnapshot = runner.snapshot();
  assert.equal(saturatedSnapshot.outstanding, 2);
  assert.ok(saturatedSnapshot.oldestOperationAgeMs >= 0);
  assert.deepEqual(saturatedSnapshot.operationNames, ["session lookup", "permission check"]);
  await assert.rejects(
    runner.run(() => Promise.resolve("unbounded"), "additional lookup"),
    ResendAuthCapacityError,
  );

  releaseFirst("first complete");
  releaseSecond("second complete");
  await runner.waitForIdle();
  assert.equal(runner.outstanding, 0);
  assert.equal(await runner.run(() => Promise.resolve("available"), "recovered lookup"), "available");
});

test("rejects invalid auth operation runner limits", () => {
  assert.throws(
    () => createResendAuthOperationRunner({ maxOutstanding: 0 }),
    /maxOutstanding/,
  );
  assert.throws(
    () => createResendAuthOperationRunner({ timeoutMs: 0 }),
    /timeoutMs/,
  );
});
