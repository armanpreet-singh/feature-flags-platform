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
  EVALUATION_TARGETING_RULE_MAX_RULES,
  EVALUATION_TARGETING_RULE_MAX_CONDITIONS,
  EVALUATION_USER_ID_MAX_LENGTH,
  evaluateEvaluationAttributeCondition,
  evaluateEvaluationTargetingRules,
  parseEvaluationTargetingRules,
  parseEvaluationAttributeCondition,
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

const condition = (attribute, operator, value) => ({ attribute, operator, value });

test("parses valid RULE-002 conditions with operator-specific operands", () => {
  const validConditions = [
    condition("plan", "exists", true),
    condition("plan", "equals", "pro"),
    condition("plan", "notEquals", null),
    condition("plan", "in", ["pro", "team"]),
    condition("plan", "notIn", ["free", "starter"]),
    condition("plan", "contains", "ro"),
    condition("plan", "startsWith", "p"),
    condition("plan", "endsWith", "o"),
    condition("seats", "greaterThan", 2),
    condition("seats", "greaterThanOrEqual", 2),
    condition("seats", "lessThan", 10),
    condition("seats", "lessThanOrEqual", 10),
  ];

  for (const input of validConditions) {
    assert.deepEqual(parseEvaluationAttributeCondition(input), input);
  }
});

test("rejects invalid RULE-002 condition keys and operator operands", () => {
  const sparse = [];
  sparse.length = 1;
  const tooManyCandidates = Array.from({ length: EVALUATION_RULE_SET_MAX_VALUES + 1 }, (_, index) => index);
  const invalidConditions = [
    condition("plan", "unknown", "pro"),
    condition("plan", "exists", "true"),
    condition("plan", "equals", { nested: true }),
    condition("plan", "notEquals", [1]),
    condition("plan", "in", []),
    condition("plan", "notIn", sparse),
    condition("plan", "in", tooManyCandidates),
    condition("plan", "contains", ""),
    condition("plan", "startsWith", 1),
    condition("plan", "endsWith", "bad\nvalue"),
    condition("seats", "greaterThan", "2"),
    condition("seats", "lessThanOrEqual", Number.POSITIVE_INFINITY),
    condition("not valid", "equals", "pro"),
    condition("constructor", "equals", "pro"),
    { attribute: "plan", operator: "equals" },
    { attribute: "plan", operator: "equals", value: "pro", extra: true },
    null,
    [],
  ];

  for (const input of invalidConditions) {
    assert.equal(parseEvaluationAttributeCondition(input), null);
    assert.equal(evaluateEvaluationAttributeCondition({ plan: "pro" }, input), false);
  }
});

test("evaluates presence and exact type-aware equality predicates", () => {
  assert.equal(evaluateEvaluationAttributeCondition({ plan: "pro" }, condition("plan", "exists", true)), true);
  assert.equal(evaluateEvaluationAttributeCondition({ plan: "pro" }, condition("missing", "exists", false)), true);
  assert.equal(evaluateEvaluationAttributeCondition({ plan: null }, condition("plan", "equals", null)), true);
  assert.equal(evaluateEvaluationAttributeCondition({ plan: "pro" }, condition("plan", "equals", "pro")), true);
  assert.equal(evaluateEvaluationAttributeCondition({ plan: "pro" }, condition("plan", "notEquals", "free")), true);
  assert.equal(evaluateEvaluationAttributeCondition({ seats: 3 }, condition("seats", "equals", "3")), false);
  assert.equal(evaluateEvaluationAttributeCondition({ seats: 3 }, condition("seats", "notEquals", "3")), false);
});

test("evaluates typed membership and does not widen negative matches on type mismatch", () => {
  assert.equal(evaluateEvaluationAttributeCondition({ plan: "pro" }, condition("plan", "in", ["free", "pro"])), true);
  assert.equal(evaluateEvaluationAttributeCondition({ plan: "pro" }, condition("plan", "notIn", ["free", "starter"])), true);
  assert.equal(evaluateEvaluationAttributeCondition({ plan: "pro" }, condition("plan", "notIn", ["pro"])), false);
  assert.equal(evaluateEvaluationAttributeCondition({ seats: 3 }, condition("seats", "in", ["3", 3])), true);
  assert.equal(evaluateEvaluationAttributeCondition({ seats: 3 }, condition("seats", "notIn", ["3"])), false);
  assert.equal(evaluateEvaluationAttributeCondition({ region: null }, condition("region", "in", [null])), true);
});

test("evaluates case-sensitive string and numeric comparison predicates", () => {
  const attributes = { label: "Starter-Pro", seats: 5 };
  assert.equal(evaluateEvaluationAttributeCondition(attributes, condition("label", "contains", "Pro")), true);
  assert.equal(evaluateEvaluationAttributeCondition(attributes, condition("label", "contains", "pro")), false);
  assert.equal(evaluateEvaluationAttributeCondition(attributes, condition("label", "startsWith", "Starter")), true);
  assert.equal(evaluateEvaluationAttributeCondition(attributes, condition("label", "endsWith", "Pro")), true);
  assert.equal(evaluateEvaluationAttributeCondition(attributes, condition("seats", "greaterThan", 4)), true);
  assert.equal(evaluateEvaluationAttributeCondition(attributes, condition("seats", "greaterThanOrEqual", 5)), true);
  assert.equal(evaluateEvaluationAttributeCondition(attributes, condition("seats", "lessThan", 6)), true);
  assert.equal(evaluateEvaluationAttributeCondition(attributes, condition("seats", "lessThanOrEqual", 5)), true);
  assert.equal(evaluateEvaluationAttributeCondition(attributes, condition("label", "greaterThan", 1)), false);
  assert.equal(evaluateEvaluationAttributeCondition(attributes, condition("seats", "startsWith", "5")), false);
});

test("missing keys never match negative predicates and null remains distinct from missing", () => {
  const absent = undefined;
  const predicates = [
    condition("plan", "equals", null),
    condition("plan", "notEquals", "pro"),
    condition("plan", "in", [null]),
    condition("plan", "notIn", ["pro"]),
    condition("plan", "contains", "p"),
    condition("plan", "startsWith", "p"),
    condition("plan", "endsWith", "o"),
    condition("plan", "greaterThan", 1),
    condition("plan", "greaterThanOrEqual", 1),
    condition("plan", "lessThan", 1),
    condition("plan", "lessThanOrEqual", 1),
  ];
  for (const input of predicates) {
    assert.equal(evaluateEvaluationAttributeCondition(absent, input), false, input.operator);
  }
  assert.equal(evaluateEvaluationAttributeCondition({ plan: null }, condition("plan", "equals", null)), true);
  assert.equal(evaluateEvaluationAttributeCondition({}, condition("plan", "exists", false)), true);
});

test("uses own attributes only and fails closed for malformed attribute containers", () => {
  const inherited = Object.assign(Object.create({ plan: "pro" }), {});
  assert.equal(evaluateEvaluationAttributeCondition(inherited, condition("plan", "equals", "pro")), false);
  assert.equal(evaluateEvaluationAttributeCondition([], condition("plan", "exists", false)), false);
  assert.equal(evaluateEvaluationAttributeCondition(null, condition("plan", "exists", false)), false);
  assert.equal(evaluateEvaluationAttributeCondition({ plan: { nested: true } }, condition("plan", "exists", true)), false);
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

test("parses bounded RULE-003 ordered rule sets with explicit all/any composition", () => {
  const rules = [
    {
      conditions: [
        condition("plan", "equals", "pro"),
        condition("seats", "greaterThanOrEqual", 5),
      ],
      match: "all",
      value: true,
    },
    {
      conditions: [condition("beta", "equals", true)],
      match: "any",
      value: false,
    },
  ];

  assert.deepEqual(parseEvaluationTargetingRules(rules), rules);
  assert.deepEqual(parseEvaluationTargetingRules([]), []);
});

test("rejects invalid RULE-003 rule shapes, condition groups and unbounded lists", () => {
  const sparseRules = [];
  sparseRules.length = 1;
  const sparseConditions = [];
  sparseConditions.length = 1;
  const tooManyRules = Array.from(
    { length: EVALUATION_TARGETING_RULE_MAX_RULES + 1 },
    () => ({
      conditions: [condition("plan", "equals", "pro")],
      match: "all",
      value: true,
    }),
  );
  const tooManyConditions = Array.from(
    { length: EVALUATION_TARGETING_RULE_MAX_CONDITIONS + 1 },
    () => condition("plan", "equals", "pro"),
  );

  const invalidRuleSets = [
    null,
    {},
    sparseRules,
    tooManyRules,
    [{}],
    [{ conditions: [], match: "all", value: true }],
    [{ conditions: sparseConditions, match: "all", value: true }],
    [{ conditions: tooManyConditions, match: "all", value: true }],
    [{ conditions: [condition("plan", "unknown", "pro")], match: "all", value: true }],
    [{ conditions: [condition("plan", "equals", "pro")], match: "ALL", value: true }],
    [{ conditions: [condition("plan", "equals", "pro")], match: "all", value: "true" }],
    [{ conditions: [condition("plan", "equals", "pro")], match: "all", value: true, extra: 1 }],
  ];

  for (const input of invalidRuleSets) {
    assert.equal(parseEvaluationTargetingRules(input), null);
    assert.equal(evaluateEvaluationTargetingRules({ plan: "pro" }, input), null);
  }
});

test("composes RULE-003 conditions with explicit all and any semantics", () => {
  const attributes = { plan: "pro", seats: 8, beta: false };
  const allMatch = evaluateEvaluationTargetingRules(attributes, [
    {
      conditions: [
        condition("plan", "equals", "pro"),
        condition("seats", "greaterThan", 3),
      ],
      match: "all",
      value: true,
    },
  ]);
  const allMismatch = evaluateEvaluationTargetingRules(attributes, [
    {
      conditions: [
        condition("plan", "equals", "pro"),
        condition("beta", "equals", true),
      ],
      match: "all",
      value: true,
    },
  ]);
  const anyMatch = evaluateEvaluationTargetingRules(attributes, [
    {
      conditions: [
        condition("plan", "equals", "free"),
        condition("beta", "equals", false),
      ],
      match: "any",
      value: false,
    },
  ]);

  assert.deepEqual(allMatch, { matched: true, ruleIndex: 0, value: true });
  assert.deepEqual(allMismatch, { matched: false });
  assert.deepEqual(anyMatch, { matched: true, ruleIndex: 0, value: false });
});

test("uses deterministic first-match-wins conflict resolution for ordered rules", () => {
  const rules = [
    {
      conditions: [condition("plan", "equals", "pro")],
      match: "all",
      value: false,
    },
    {
      conditions: [condition("plan", "equals", "pro")],
      match: "any",
      value: true,
    },
  ];

  assert.deepEqual(
    evaluateEvaluationTargetingRules({ plan: "pro" }, rules),
    { matched: true, ruleIndex: 0, value: false },
  );
  assert.deepEqual(
    evaluateEvaluationTargetingRules({ plan: "free" }, rules),
    { matched: false },
  );
  assert.deepEqual(evaluateEvaluationTargetingRules({}, []), { matched: false });
  assert.deepEqual(
    evaluateEvaluationTargetingRules({ plan: "pro" }, [
      {
        conditions: [condition("missing", "equals", "pro")],
        match: "any",
        value: true,
      },
    ]),
    { matched: false },
  );
});

