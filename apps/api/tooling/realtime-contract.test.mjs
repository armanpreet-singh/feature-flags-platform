import assert from "node:assert/strict";
import test from "node:test";

import {
  createEvaluationRefreshEvent,
  EVALUATION_REFRESH_EVENT_TYPE,
  EVALUATION_REFRESH_EVENT_VERSION,
  parseEvaluationRefreshEvent,
} from "@feature-flags/contracts/realtime";

test("the refresh event has a stable, minimal versioned payload", () => {
  assert.equal(EVALUATION_REFRESH_EVENT_TYPE, "evaluation.refresh");
  assert.equal(EVALUATION_REFRESH_EVENT_VERSION, 1);
  assert.deepEqual(createEvaluationRefreshEvent(), {
    type: "evaluation.refresh",
    version: 1,
  });
});

test("the parser accepts and canonicalizes the exact refresh payload", () => {
  const parsed = parseEvaluationRefreshEvent(
    JSON.parse('{"type":"evaluation.refresh","version":1}'),
  );

  assert.deepEqual(parsed, createEvaluationRefreshEvent());
});

test("the parser rejects unsupported event versions and names", () => {
  for (const value of [
    { type: "evaluation.refresh", version: 0 },
    { type: "evaluation.refresh", version: 2 },
    { type: "evaluation.changed", version: 1 },
    { type: "refresh", version: 1 },
    { type: "evaluation.refresh" },
    { version: 1 },
  ]) {
    assert.equal(parseEvaluationRefreshEvent(value), null);
  }
});

test("the parser rejects identifiers, decisions, secrets and extra fields", () => {
  for (const value of [
    { type: "evaluation.refresh", version: 1, environmentId: "env-1" },
    { type: "evaluation.refresh", version: 1, organizationId: "org-1" },
    { type: "evaluation.refresh", version: 1, flagKey: "checkout-v2" },
    { type: "evaluation.refresh", version: 1, value: true },
    { type: "evaluation.refresh", version: 1, credential: "ff_eval_secret" },
    { type: "evaluation.refresh", version: 1, userId: "user-1" },
  ]) {
    assert.equal(parseEvaluationRefreshEvent(value), null);
  }
});

test("the parser rejects non-records, inherited keys, accessors and symbols", () => {
  class EventLike {
    type = "evaluation.refresh";
    version = 1;
  }

  const inherited = Object.create({
    type: "evaluation.refresh",
    version: 1,
  });
  const accessor = {};
  Object.defineProperties(accessor, {
    type: { enumerable: true, get: () => "evaluation.refresh" },
    version: { enumerable: true, value: 1 },
  });
  const withSymbol = {
    type: "evaluation.refresh",
    version: 1,
    [Symbol("extra")]: "not allowed",
  };

  for (const value of [null, undefined, [], "evaluation.refresh", new EventLike(), inherited, accessor, withSymbol]) {
    assert.equal(parseEvaluationRefreshEvent(value), null);
  }
});
