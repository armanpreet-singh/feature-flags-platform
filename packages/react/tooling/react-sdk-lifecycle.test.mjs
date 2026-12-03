import assert from "node:assert/strict";
import test from "node:test";

import {
  createFeatureFlagRequestKey,
  startFeatureFlagEvaluation,
  startFeatureFlagRefreshSubscription,
} from "../dist/evaluation.js";

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

test("refresh revision creates a distinct evaluation generation", () => {
  const initial = createFeatureFlagRequestKey("checkout-v2", '{"plan":"free"}', false, 0);
  const refreshed = createFeatureFlagRequestKey("checkout-v2", '{"plan":"free"}', false, 1);
  assert.notEqual(refreshed, initial);
  assert.equal(
    createFeatureFlagRequestKey("checkout-v2", '{"plan":"free"}', false, 1),
    refreshed,
  );
});

test("evaluation runs asynchronously and commits a Boolean result", async () => {
  const events = [];
  const cleanup = startFeatureFlagEvaluation(
    async (request) => {
      events.push(`evaluate:${request.flagKey}`);
      return true;
    },
    { flagKey: "checkout-v2" },
    (value) => events.push(`success:${value}`),
    (error) => events.push(`error:${error.message}`),
  );

  assert.deepEqual(events, [], "the evaluator is not called during render/setup");
  await flushMicrotasks();
  assert.deepEqual(events, ["evaluate:checkout-v2", "success:true"]);
  cleanup();
});

test("a late result from an obsolete request is discarded after inputs change", async () => {
  const first = deferred();
  const second = deferred();
  const commits = [];

  const disposeFirst = startFeatureFlagEvaluation(
    () => first.promise,
    { flagKey: "checkout-v1" },
    (value) => commits.push(`first:${value}`),
    (error) => commits.push(`first-error:${error.message}`),
  );
  await flushMicrotasks();

  disposeFirst();
  const disposeSecond = startFeatureFlagEvaluation(
    () => second.promise,
    { flagKey: "checkout-v2" },
    (value) => commits.push(`second:${value}`),
    (error) => commits.push(`second-error:${error.message}`),
  );
  await flushMicrotasks();

  first.resolve(true);
  second.resolve(false);
  await flushMicrotasks();

  assert.deepEqual(commits, ["second:false"]);
  disposeSecond();
});

test("unmount cleanup prevents a pending evaluation from committing", async () => {
  const pending = deferred();
  const commits = [];
  const cleanup = startFeatureFlagEvaluation(
    () => pending.promise,
    { flagKey: "checkout-v2" },
    (value) => commits.push(value),
    (error) => commits.push(error),
  );

  await flushMicrotasks();
  cleanup();
  pending.resolve(true);
  await flushMicrotasks();

  assert.deepEqual(commits, []);
});

test("evaluation rejection and non-Boolean results enter the error path", async () => {
  const states = [];
  const cleanup = startFeatureFlagEvaluation(
    async () => {
      throw new Error("server action unavailable");
    },
    { flagKey: "checkout-v2" },
    (value) => states.push({ value, error: null }),
    (error) => states.push({ value: false, error }),
  );
  await flushMicrotasks();
  cleanup();

  assert.equal(states.length, 1);
  assert.equal(states[0].value, false);
  assert.match(states[0].error.message, /server action unavailable/u);

  const invalid = [];
  const cleanupInvalid = startFeatureFlagEvaluation(
    async () => "true",
    { flagKey: "checkout-v2" },
    (value) => invalid.push({ value, error: null }),
    (error) => invalid.push({ value: false, error }),
  );
  await flushMicrotasks();
  cleanupInvalid();

  assert.equal(invalid.length, 1);
  assert.equal(invalid[0].value, false);
  assert.ok(invalid[0].error instanceof TypeError);
});

test("refresh subscription forwards refresh events and closes on cleanup", () => {
  let notify;
  let closed = 0;
  let refreshes = 0;
  const errors = [];
  const cleanup = startFeatureFlagRefreshSubscription(
    (onRefresh) => {
      notify = onRefresh;
      return { close: () => { closed += 1; } };
    },
    () => { refreshes += 1; },
    (error) => errors.push(error),
  );

  notify();
  assert.equal(refreshes, 1);
  cleanup();
  assert.equal(closed, 1);
  assert.deepEqual(errors, []);
});

test("refresh subscription setup errors are normalized and isolated", () => {
  const errors = [];
  const cleanup = startFeatureFlagRefreshSubscription(
    () => { throw "offline"; },
    () => undefined,
    (error) => errors.push(error),
  );

  assert.equal(errors.length, 1);
  assert.ok(errors[0] instanceof Error);
  assert.match(errors[0].message, /refresh subscription failed/u);
  assert.doesNotThrow(cleanup);
});
