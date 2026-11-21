import assert from "node:assert/strict";
import test from "node:test";

import {
  createConfiguredEvaluationResponse,
  createDefaultEvaluationResponse,
  createRolloutEvaluationResponse,
  EVALUATION_FLAG_KEY_MAX_LENGTH,
  isEvaluationFlagKey,
  EVALUATION_REASON,
} from "@feature-flags/contracts/evaluation";

test("evaluation flag keys use the existing lowercase kebab-case contract", () => {
  assert.equal(EVALUATION_FLAG_KEY_MAX_LENGTH, 63);
  assert.equal(isEvaluationFlagKey("checkout-v2"), true);
  assert.equal(isEvaluationFlagKey("a"), true);
  assert.equal(isEvaluationFlagKey("a".repeat(63)), true);
  assert.equal(isEvaluationFlagKey("a".repeat(64)), false);

  for (const invalid of [
    "",
    "-leading",
    "trailing-",
    "double--dash",
    "Upper-case",
    "has_underscore",
    "has space",
  ]) {
    assert.equal(
      isEvaluationFlagKey(invalid),
      false,
      invalid,
    );
  }
});

test("configured evaluations preserve their Boolean state", () => {
  assert.deepEqual(
    createConfiguredEvaluationResponse("checkout-v2", true),
    {
      flagKey: "checkout-v2",
      value: true,
      reason: EVALUATION_REASON.CONFIGURED,
    },
  );

  assert.deepEqual(
    createConfiguredEvaluationResponse("checkout-v2", false),
    {
      flagKey: "checkout-v2",
      value: false,
      reason: EVALUATION_REASON.CONFIGURED,
    },
  );
});

test("default evaluations always fail closed without exposing lookup cause", () => {
  assert.deepEqual(
    createDefaultEvaluationResponse("checkout-v2"),
    {
      flagKey: "checkout-v2",
      value: false,
      reason: EVALUATION_REASON.DEFAULT,
    },
  );

  assert.deepEqual(
    createDefaultEvaluationResponse("unknown-flag"),
    {
      flagKey: "unknown-flag",
      value: false,
      reason: EVALUATION_REASON.DEFAULT,
    },
  );
});


test("percentage rollout outcomes use the ROLLOUT reason", () => {
  assert.deepEqual(createRolloutEvaluationResponse("checkout-v2", true), {
    flagKey: "checkout-v2",
    value: true,
    reason: EVALUATION_REASON.ROLLOUT,
  });
  assert.deepEqual(createRolloutEvaluationResponse("checkout-v2", false), {
    flagKey: "checkout-v2",
    value: false,
    reason: EVALUATION_REASON.ROLLOUT,
  });
});
