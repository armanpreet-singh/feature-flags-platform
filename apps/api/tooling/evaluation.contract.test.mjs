import assert from "node:assert/strict";
import test from "node:test";

import {
  createConfiguredEvaluationResponse,
  createDefaultEvaluationResponse,
  EVALUATION_ATTRIBUTE_KEY_MAX_LENGTH,
  EVALUATION_ATTRIBUTE_VALUE_MAX_LENGTH,
  EVALUATION_CONTEXT_MAX_ATTRIBUTES,
  EVALUATION_FLAG_KEY_MAX_LENGTH,
  EVALUATION_REASON,
  EVALUATION_RULE_OPERATOR,
  EVALUATION_RULE_SET_MAX_VALUES,
  EVALUATION_USER_ID_MAX_LENGTH,
  isEvaluationFlagKey,
  parseEvaluationRequest,
} from "@feature-flags/contracts/evaluation";

const validRequest = () => ({
  flagKey: "checkout-v2",
  context: {
    userId: "user-42",
    attributes: {
      plan: "pro",
      beta: true,
      seats: 12,
      region: null,
    },
  },
});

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
    assert.equal(isEvaluationFlagKey(invalid), false, invalid);
  }
});

test("accepts a stable user context with optional scalar attributes", () => {
  assert.equal(EVALUATION_USER_ID_MAX_LENGTH, 256);
  assert.equal(EVALUATION_ATTRIBUTE_KEY_MAX_LENGTH, 64);
  assert.equal(EVALUATION_ATTRIBUTE_VALUE_MAX_LENGTH, 256);
  assert.equal(EVALUATION_CONTEXT_MAX_ATTRIBUTES, 32);

  assert.deepEqual(parseEvaluationRequest(validRequest()), validRequest());
  assert.deepEqual(
    parseEvaluationRequest({
      flagKey: "checkout-v2",
      context: { userId: "anonymous-installation-1" },
    }),
    {
      flagKey: "checkout-v2",
      context: { userId: "anonymous-installation-1" },
    },
  );
});

test("publishes the RULE-001 attribute targeting operator contract", () => {
  assert.equal(EVALUATION_RULE_SET_MAX_VALUES, 50);
  assert.deepEqual(Object.values(EVALUATION_RULE_OPERATOR), [
    "exists",
    "equals",
    "notEquals",
    "in",
    "notIn",
    "contains",
    "startsWith",
    "endsWith",
    "greaterThan",
    "greaterThanOrEqual",
    "lessThan",
    "lessThanOrEqual",
  ]);
});

test("rejects malformed or unbounded evaluation requests", () => {
  const tooManyAttributes = Object.fromEntries(
    Array.from({ length: EVALUATION_CONTEXT_MAX_ATTRIBUTES + 1 }, (_, index) => [
      `attribute-${index}`,
      index,
    ]),
  );

  const invalidRequests = [
    null,
    [],
    {},
    { flagKey: "checkout-v2" },
    { flagKey: "Checkout_V2", context: { userId: "user-42" } },
    { flagKey: "checkout-v2", context: {} },
    { flagKey: "checkout-v2", context: { userId: "" } },
    { flagKey: "checkout-v2", context: { userId: "   " } },
    { flagKey: "checkout-v2", context: { userId: " user-42" } },
    {
      flagKey: "checkout-v2",
      context: { userId: "u".repeat(EVALUATION_USER_ID_MAX_LENGTH + 1) },
    },
    {
      flagKey: "checkout-v2",
      context: { userId: "user\n42" },
    },
    {
      flagKey: "checkout-v2",
      context: { userId: "user-42", extra: "not-allowed" },
    },
    {
      flagKey: "checkout-v2",
      context: { userId: "user-42", attributes: [] },
    },
    {
      flagKey: "checkout-v2",
      context: { userId: "user-42", attributes: { nested: { value: true } } },
    },
    {
      flagKey: "checkout-v2",
      context: { userId: "user-42", attributes: { list: ["a", "b"] } },
    },
    {
      flagKey: "checkout-v2",
      context: { userId: "user-42", attributes: { notFinite: Number.POSITIVE_INFINITY } },
    },
    {
      flagKey: "checkout-v2",
      context: {
        userId: "user-42",
        attributes: { tooLong: "x".repeat(EVALUATION_ATTRIBUTE_VALUE_MAX_LENGTH + 1) },
      },
    },
    {
      flagKey: "checkout-v2",
      context: { userId: "user-42", attributes: { "invalid key": "value" } },
    },
    {
      flagKey: "checkout-v2",
      context: { userId: "user-42", attributes: { constructor: "value" } },
    },
    {
      flagKey: "checkout-v2",
      context: { userId: "user-42", attributes: tooManyAttributes },
    },
    {
      flagKey: "checkout-v2",
      context: { userId: "user-42" },
      environmentId: "caller-selected-environment",
    },
    {
      flagKey: "checkout-v2",
      context: { userId: "user-42" },
      organizationId: "caller-selected-organization",
    },
  ];

  for (const input of invalidRequests) {
    assert.equal(parseEvaluationRequest(input), null, JSON.stringify(input));
  }
});

test("configured evaluations preserve their Boolean state", () => {
  assert.deepEqual(createConfiguredEvaluationResponse("checkout-v2", true), {
    flagKey: "checkout-v2",
    value: true,
    reason: EVALUATION_REASON.CONFIGURED,
  });

  assert.deepEqual(createConfiguredEvaluationResponse("checkout-v2", false), {
    flagKey: "checkout-v2",
    value: false,
    reason: EVALUATION_REASON.CONFIGURED,
  });
});

test("default evaluations always fail closed without exposing lookup cause", () => {
  assert.deepEqual(createDefaultEvaluationResponse("checkout-v2"), {
    flagKey: "checkout-v2",
    value: false,
    reason: EVALUATION_REASON.DEFAULT,
  });

  assert.deepEqual(createDefaultEvaluationResponse("unknown-flag"), {
    flagKey: "unknown-flag",
    value: false,
    reason: EVALUATION_REASON.DEFAULT,
  });
});
