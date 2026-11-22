/**
 * Stable, environment-scoped Boolean evaluation contract.
 *
 * The evaluation credential (introduced by EVAL-004) identifies the one
 * environment to evaluate against. The request may contain user context, but
 * it must never select an organization, project, or environment.
 */

export const EVALUATION_FLAG_KEY_MAX_LENGTH = 63;
export const EVALUATION_USER_ID_MAX_LENGTH = 256;
export const EVALUATION_ATTRIBUTE_KEY_MAX_LENGTH = 64;
export const EVALUATION_ATTRIBUTE_VALUE_MAX_LENGTH = 256;
export const EVALUATION_CONTEXT_MAX_ATTRIBUTES = 32;

export const EVALUATION_FLAG_KEY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const EVALUATION_ATTRIBUTE_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]*$/;
const CONTROL_CHARACTERS_PATTERN = /[\u0000-\u001f\u007f]/u;
const RESERVED_ATTRIBUTE_KEYS = new Set(["constructor", "prototype"]);

export function isEvaluationFlagKey(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= EVALUATION_FLAG_KEY_MAX_LENGTH &&
    EVALUATION_FLAG_KEY_PATTERN.test(value)
  );
}

export type EvaluationAttributeValue = string | number | boolean | null;

/**
 * Atomic targeting operators published by RULE-001.
 *
 * The shared contract keeps operator-specific operand types stable across the
 * API and future SDKs; RULE-002/003 provide the pure predicate and rule helpers.
 */
export const EVALUATION_RULE_OPERATOR = {
  EXISTS: "exists",
  EQUALS: "equals",
  NOT_EQUALS: "notEquals",
  IN: "in",
  NOT_IN: "notIn",
  CONTAINS: "contains",
  STARTS_WITH: "startsWith",
  ENDS_WITH: "endsWith",
  GREATER_THAN: "greaterThan",
  GREATER_THAN_OR_EQUAL: "greaterThanOrEqual",
  LESS_THAN: "lessThan",
  LESS_THAN_OR_EQUAL: "lessThanOrEqual",
} as const;

export type EvaluationRuleOperator =
  (typeof EVALUATION_RULE_OPERATOR)[keyof typeof EVALUATION_RULE_OPERATOR];

/** Maximum number of scalar candidates accepted by an in/notIn validator. */
export const EVALUATION_RULE_SET_MAX_VALUES = 50;

/**
 * One typed attribute predicate. in/notIn require at least one candidate;
 * the runtime validator also enforces EVALUATION_RULE_SET_MAX_VALUES.
 */
export type EvaluationAttributeCondition =
  | {
      readonly attribute: string;
      readonly operator: typeof EVALUATION_RULE_OPERATOR.EXISTS;
      readonly value: boolean;
    }
  | {
      readonly attribute: string;
      readonly operator:
        | typeof EVALUATION_RULE_OPERATOR.EQUALS
        | typeof EVALUATION_RULE_OPERATOR.NOT_EQUALS;
      readonly value: EvaluationAttributeValue;
    }
  | {
      readonly attribute: string;
      readonly operator:
        | typeof EVALUATION_RULE_OPERATOR.IN
        | typeof EVALUATION_RULE_OPERATOR.NOT_IN;
      readonly value: readonly [
        EvaluationAttributeValue,
        ...EvaluationAttributeValue[],
      ];
    }
  | {
      readonly attribute: string;
      readonly operator:
        | typeof EVALUATION_RULE_OPERATOR.CONTAINS
        | typeof EVALUATION_RULE_OPERATOR.STARTS_WITH
        | typeof EVALUATION_RULE_OPERATOR.ENDS_WITH;
      readonly value: string;
    }
  | {
      readonly attribute: string;
      readonly operator:
        | typeof EVALUATION_RULE_OPERATOR.GREATER_THAN
        | typeof EVALUATION_RULE_OPERATOR.GREATER_THAN_OR_EQUAL
        | typeof EVALUATION_RULE_OPERATOR.LESS_THAN
        | typeof EVALUATION_RULE_OPERATOR.LESS_THAN_OR_EQUAL;
      readonly value: number;
    };

export interface EvaluationUserContext {
  /** Stable, opaque identifier used for per-user evaluation and assignment. */
  readonly userId: string;
  /** Optional, shallow custom attributes; nested values are intentionally unsupported. */
  readonly attributes?: Readonly<Record<string, EvaluationAttributeValue>>;
}

export interface EvaluationRequest {
  readonly flagKey: string;
  readonly context: EvaluationUserContext;
}

export interface EvaluationResponse {
  readonly flagKey: string;
  readonly value: boolean;
  readonly reason: EvaluationReason;
}

export const EVALUATION_REASON = {
  CONFIGURED: "CONFIGURED",
  DEFAULT: "DEFAULT",
  ROLLOUT: "ROLLOUT",
  TARGETING: "TARGETING",
} as const;

export type EvaluationReason =
  (typeof EVALUATION_REASON)[keyof typeof EVALUATION_REASON];

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasOnlyKeys(
  value: Record<string, unknown>,
  allowedKeys: readonly string[],
): boolean {
  return Object.keys(value).every((key) => allowedKeys.includes(key));
}

function isValidUserId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= EVALUATION_USER_ID_MAX_LENGTH &&
    value.trim() === value &&
    !CONTROL_CHARACTERS_PATTERN.test(value)
  );
}

function isEvaluationAttributeValue(
  value: unknown,
): value is EvaluationAttributeValue {
  if (value === null || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);

  return (
    typeof value === "string" &&
    value.length <= EVALUATION_ATTRIBUTE_VALUE_MAX_LENGTH &&
    !CONTROL_CHARACTERS_PATTERN.test(value)
  );
}

/**
 * Validate and copy an untrusted evaluation request.
 *
 * Requests are deliberately strict: only flagKey and context are accepted;
 * context requires a stable userId and permits at most 32 scalar attributes.
 * This keeps payload size and shape bounded before persistence or evaluation.
 */
export function parseEvaluationRequest(
  value: unknown,
): EvaluationRequest | null {
  if (!isPlainRecord(value) || !hasOnlyKeys(value, ["flagKey", "context"])) {
    return null;
  }

  if (
    typeof value.flagKey !== "string" ||
    !isEvaluationFlagKey(value.flagKey) ||
    !isPlainRecord(value.context) ||
    !hasOnlyKeys(value.context, ["userId", "attributes"]) ||
    !isValidUserId(value.context.userId)
  ) {
    return null;
  }

  let attributes: Record<string, EvaluationAttributeValue> | undefined;
  if (Object.hasOwn(value.context, "attributes")) {
    const suppliedAttributes = value.context.attributes;
    if (
      !isPlainRecord(suppliedAttributes) ||
      Object.keys(suppliedAttributes).length > EVALUATION_CONTEXT_MAX_ATTRIBUTES
    ) {
      return null;
    }

    attributes = {};
    for (const [key, attributeValue] of Object.entries(suppliedAttributes)) {
      if (
        key.length === 0 ||
        key.length > EVALUATION_ATTRIBUTE_KEY_MAX_LENGTH ||
        !EVALUATION_ATTRIBUTE_KEY_PATTERN.test(key) ||
        RESERVED_ATTRIBUTE_KEYS.has(key) ||
        !isEvaluationAttributeValue(attributeValue)
      ) {
        return null;
      }

      attributes[key] = attributeValue;
    }
  }

  return {
    flagKey: value.flagKey,
    context: {
      userId: value.context.userId,
      ...(attributes === undefined ? {} : { attributes }),
    },
  };
}

/**
 * Parse one untrusted targeting condition into the canonical RULE contract.
 * Returns null for malformed keys, unknown operators and invalid operands.
 */
export function parseEvaluationAttributeCondition(
  value: unknown,
): EvaluationAttributeCondition | null {
  if (
    !isPlainRecord(value) ||
    !hasOnlyKeys(value, ["attribute", "operator", "value"]) ||
    Object.keys(value).length !== 3 ||
    typeof value.attribute !== "string" ||
    value.attribute.length === 0 ||
    value.attribute.length > EVALUATION_ATTRIBUTE_KEY_MAX_LENGTH ||
    !EVALUATION_ATTRIBUTE_KEY_PATTERN.test(value.attribute) ||
    RESERVED_ATTRIBUTE_KEYS.has(value.attribute) ||
    !isEvaluationRuleOperator(value.operator)
  ) {
    return null;
  }

  const attribute = value.attribute;
  const operator = value.operator;
  const operand = value.value;

  if (operator === EVALUATION_RULE_OPERATOR.EXISTS) {
    return typeof operand === "boolean"
      ? { attribute, operator, value: operand }
      : null;
  }

  if (
    operator === EVALUATION_RULE_OPERATOR.EQUALS ||
    operator === EVALUATION_RULE_OPERATOR.NOT_EQUALS
  ) {
    return isEvaluationAttributeValue(operand)
      ? { attribute, operator, value: operand }
      : null;
  }

  if (
    operator === EVALUATION_RULE_OPERATOR.IN ||
    operator === EVALUATION_RULE_OPERATOR.NOT_IN
  ) {
    if (
      !Array.isArray(operand) ||
      operand.length === 0 ||
      operand.length > EVALUATION_RULE_SET_MAX_VALUES
    ) {
      return null;
    }

    const candidates: EvaluationAttributeValue[] = [];
    for (let index = 0; index < operand.length; index += 1) {
      if (
        !Object.hasOwn(operand, index) ||
        !isEvaluationAttributeValue(operand[index])
      ) {
        return null;
      }
      candidates.push(operand[index]);
    }

    return {
      attribute,
      operator,
      value: candidates as [EvaluationAttributeValue, ...EvaluationAttributeValue[]],
    };
  }

  if (
    operator === EVALUATION_RULE_OPERATOR.CONTAINS ||
    operator === EVALUATION_RULE_OPERATOR.STARTS_WITH ||
    operator === EVALUATION_RULE_OPERATOR.ENDS_WITH
  ) {
    return (
      typeof operand === "string" &&
      operand.length > 0 &&
      isEvaluationAttributeValue(operand)
    )
      ? { attribute, operator, value: operand }
      : null;
  }

  if (
    operator === EVALUATION_RULE_OPERATOR.GREATER_THAN ||
    operator === EVALUATION_RULE_OPERATOR.GREATER_THAN_OR_EQUAL ||
    operator === EVALUATION_RULE_OPERATOR.LESS_THAN ||
    operator === EVALUATION_RULE_OPERATOR.LESS_THAN_OR_EQUAL
  ) {
    return typeof operand === "number" && Number.isFinite(operand)
      ? { attribute, operator, value: operand }
      : null;
  }

  return null;
}

function isEvaluationRuleOperator(
  value: unknown,
): value is EvaluationRuleOperator {
  return (
    typeof value === "string" &&
    Object.values(EVALUATION_RULE_OPERATOR).some((operator) => operator === value)
  );
}

function hasSameScalarType(
  left: EvaluationAttributeValue,
  right: EvaluationAttributeValue,
): boolean {
  if (left === null || right === null) return left === null && right === null;
  return typeof left === typeof right;
}

/**
 * Evaluate one validated atomic attribute condition.
 *
 * The condition is re-parsed at this boundary so untyped JavaScript callers
 * cannot bypass operand validation. Invalid conditions and malformed
 * attribute containers fail closed. Missing attributes only match
 * `exists` with a false operand.
 */
export function evaluateEvaluationAttributeCondition(
  attributes: unknown,
  input: unknown,
): boolean {
  const condition = parseEvaluationAttributeCondition(input);
  if (!condition) return false;

  const attributeRecord =
    attributes === undefined
      ? {}
      : isPlainRecord(attributes)
        ? attributes
        : null;
  if (attributeRecord === null) return false;

  const present = Object.hasOwn(attributeRecord, condition.attribute);
  if (!present) {
    return (
      condition.operator === EVALUATION_RULE_OPERATOR.EXISTS &&
      condition.value === false
    );
  }

  const actual = attributeRecord[condition.attribute];
  if (!isEvaluationAttributeValue(actual)) return false;

  switch (condition.operator) {
    case EVALUATION_RULE_OPERATOR.EXISTS:
      return condition.value === true;

    case EVALUATION_RULE_OPERATOR.EQUALS:
    case EVALUATION_RULE_OPERATOR.NOT_EQUALS: {
      if (!hasSameScalarType(actual, condition.value)) return false;
      return condition.operator === EVALUATION_RULE_OPERATOR.EQUALS
        ? actual === condition.value
        : actual !== condition.value;
    }

    case EVALUATION_RULE_OPERATOR.IN:
    case EVALUATION_RULE_OPERATOR.NOT_IN: {
      const compatibleCandidates = condition.value.filter((candidate) =>
        hasSameScalarType(actual, candidate),
      );
      if (compatibleCandidates.length === 0) return false;
      const included = compatibleCandidates.some((candidate) => candidate === actual);
      return condition.operator === EVALUATION_RULE_OPERATOR.IN
        ? included
        : !included;
    }

    case EVALUATION_RULE_OPERATOR.CONTAINS:
      return typeof actual === "string" && actual.includes(condition.value);

    case EVALUATION_RULE_OPERATOR.STARTS_WITH:
      return typeof actual === "string" && actual.startsWith(condition.value);

    case EVALUATION_RULE_OPERATOR.ENDS_WITH:
      return typeof actual === "string" && actual.endsWith(condition.value);

    case EVALUATION_RULE_OPERATOR.GREATER_THAN:
      return typeof actual === "number" && actual > condition.value;

    case EVALUATION_RULE_OPERATOR.GREATER_THAN_OR_EQUAL:
      return typeof actual === "number" && actual >= condition.value;

    case EVALUATION_RULE_OPERATOR.LESS_THAN:
      return typeof actual === "number" && actual < condition.value;

    case EVALUATION_RULE_OPERATOR.LESS_THAN_OR_EQUAL:
      return typeof actual === "number" && actual <= condition.value;
  }
  return false;
}
export function createConfiguredEvaluationResponse(
  flagKey: string,
  value: boolean,
): EvaluationResponse {
  return {
    flagKey,
    value,
    reason: EVALUATION_REASON.CONFIGURED,
  };
}

/**
 * Return the contract's fail-closed value. Use the same DEFAULT reason for an
 * unknown/archived flag and a missing environment config so callers cannot
 * distinguish those lookup cases from the response body.
 */
export function createDefaultEvaluationResponse(
  flagKey: string,
): EvaluationResponse {
  return {
    flagKey,
    value: false,
    reason: EVALUATION_REASON.DEFAULT,
  };
}

/** Return the outcome of a percentage-based user allocation decision. */
export function createRolloutEvaluationResponse(
  flagKey: string,
  value: boolean,
): EvaluationResponse {
  return {
    flagKey,
    value,
    reason: EVALUATION_REASON.ROLLOUT,
  };
}

/** Return a Boolean decision made by an explicit matching targeting rule. */
export function createTargetingEvaluationResponse(
  flagKey: string,
  value: boolean,
): EvaluationResponse {
  return {
    flagKey,
    value,
    reason: EVALUATION_REASON.TARGETING,
  };
}

/** Maximum number of ordered targeting rules accepted in one rule set. */
export const EVALUATION_TARGETING_RULE_MAX_RULES = 100;

/** Maximum number of atomic predicates in one rule's condition group. */
export const EVALUATION_TARGETING_RULE_MAX_CONDITIONS = 10;

/** Boolean composition applied to a rule's condition group. */
export const EVALUATION_TARGETING_MATCH = {
  ALL: "all",
  ANY: "any",
} as const;

export type EvaluationTargetingMatch =
  (typeof EVALUATION_TARGETING_MATCH)[keyof typeof EVALUATION_TARGETING_MATCH];

/**
 * One ordered targeting rule. Conditions are combined using the explicit
 * match mode; the first matching rule in the supplied array wins.
 */
/**
 * A reference to a reusable named user segment inside a targeting rule.
 * Missing segment definitions fail closed for both positive and negative refs.
 */
export type EvaluationSegmentReference =
  | { readonly segment: string }
  | { readonly notSegment: string };

export type EvaluationTargetingCondition =
  | EvaluationAttributeCondition
  | EvaluationSegmentReference;

/** Maximum number of reusable user segments in one supplied segment registry. */
export const EVALUATION_USER_SEGMENT_MAX_SEGMENTS = 100;

/** Maximum number of atomic predicates in one reusable segment. */
export const EVALUATION_USER_SEGMENT_MAX_CONDITIONS =
  EVALUATION_TARGETING_RULE_MAX_CONDITIONS;

/** Stable kebab-case identifier for a reusable user segment. */
export const EVALUATION_USER_SEGMENT_KEY_MAX_LENGTH = 63;

/** A named reusable user audience, defined only by atomic attribute predicates. */
export type EvaluationUserSegment = {
  readonly key: string;
  readonly conditions: readonly EvaluationAttributeCondition[];
  readonly match: EvaluationTargetingMatch;
};

/** A validated registry of reusable segments, unique by key. */
export type EvaluationUserSegments = readonly EvaluationUserSegment[];

export type EvaluationTargetingRule = {
  readonly conditions: readonly EvaluationTargetingCondition[];
  readonly match: EvaluationTargetingMatch;
  readonly value: boolean;
};

/** A bounded, ordered sequence of targeting rules. */
export type EvaluationTargetingRules = readonly EvaluationTargetingRule[];

export type EvaluationTargetingResult =
  | {
      readonly matched: true;
      readonly ruleIndex: number;
      readonly value: boolean;
    }
  | {
      readonly matched: false;
    };

/**
 * Parse an untrusted ordered targeting rule set.
 *
 * Each rule must contain 1–10 valid atomic conditions, an explicit all/any
 * composition mode, and a Boolean result. The ordered list may be empty
 * (meaning no rule applies) and is bounded to 100 rules. Sparse arrays and
 * unknown object properties are rejected.
 */
export function parseEvaluationTargetingRules(
  value: unknown,
): EvaluationTargetingRules | null {
  if (!Array.isArray(value) || value.length > EVALUATION_TARGETING_RULE_MAX_RULES) {
    return null;
  }

  const rules: EvaluationTargetingRule[] = [];
  for (let ruleIndex = 0; ruleIndex < value.length; ruleIndex += 1) {
    if (!Object.hasOwn(value, ruleIndex)) return null;
    const candidate = value[ruleIndex];

    if (
      !isPlainRecord(candidate) ||
      !hasOnlyKeys(candidate, ["conditions", "match", "value"]) ||
      Object.keys(candidate).length !== 3 ||
      (candidate.match !== EVALUATION_TARGETING_MATCH.ALL &&
        candidate.match !== EVALUATION_TARGETING_MATCH.ANY) ||
      typeof candidate.value !== "boolean" ||
      !Array.isArray(candidate.conditions) ||
      candidate.conditions.length === 0 ||
      candidate.conditions.length > EVALUATION_TARGETING_RULE_MAX_CONDITIONS
    ) {
      return null;
    }

    const conditions: EvaluationTargetingCondition[] = [];
    for (
      let conditionIndex = 0;
      conditionIndex < candidate.conditions.length;
      conditionIndex += 1
    ) {
      if (!Object.hasOwn(candidate.conditions, conditionIndex)) return null;
      const condition = parseEvaluationTargetingCondition(
        candidate.conditions[conditionIndex],
      );
      if (!condition) return null;
      conditions.push(condition);
    }

    rules.push({
      conditions,
      match: candidate.match,
      value: candidate.value,
    });
  }

  return rules;
}

/**
 * Evaluate an ordered targeting rule set against a flat attribute map.
 *
 * All conditions in an "all" rule must match; any condition in an "any" rule
 * may match. Rules are checked in array order and the first match wins,
 * including a matching rule whose result is false. A valid set with no match
 * returns { matched: false }; an invalid rule set returns null. No fallback
 * value is selected here—callers own fallback/evaluation integration.
 */
export function evaluateEvaluationTargetingRules(
  attributes: unknown,
  input: unknown,
  segmentInput: unknown = [],
): EvaluationTargetingResult | null {
  const rules = parseEvaluationTargetingRules(input);
  const segments = parseEvaluationUserSegments(segmentInput);
  if (!rules || !segments) return null;

  const segmentMap = new Map<string, EvaluationUserSegment>(
    segments.map((segment) => [segment.key, segment] as const),
  );

  for (let ruleIndex = 0; ruleIndex < rules.length; ruleIndex += 1) {
    const rule = rules[ruleIndex];
    if (!rule) return null;
    const matched =
      rule.match === EVALUATION_TARGETING_MATCH.ALL
        ? rule.conditions.every((condition) =>
            evaluateEvaluationTargetingCondition(attributes, condition, segmentMap),
          )
        : rule.conditions.some((condition) =>
            evaluateEvaluationTargetingCondition(attributes, condition, segmentMap),
          );

    if (matched) {
      return {
        matched: true,
        ruleIndex,
        value: rule.value,
      };
    }
  }

  return { matched: false };
}

/** Return whether a segment identifier follows the stable kebab-case key rules. */
export function isEvaluationUserSegmentKey(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= EVALUATION_USER_SEGMENT_KEY_MAX_LENGTH &&
    isEvaluationFlagKey(value)
  );
}

function parseEvaluationTargetingCondition(
  value: unknown,
): EvaluationTargetingCondition | null {
  const attributeCondition = parseEvaluationAttributeCondition(value);
  if (attributeCondition) return attributeCondition;

  if (!isPlainRecord(value) || Object.keys(value).length !== 1) return null;

  if (
    hasOnlyKeys(value, ["segment"]) &&
    typeof value.segment === "string" &&
    isEvaluationUserSegmentKey(value.segment)
  ) {
    return { segment: value.segment };
  }

  if (
    hasOnlyKeys(value, ["notSegment"]) &&
    typeof value.notSegment === "string" &&
    isEvaluationUserSegmentKey(value.notSegment)
  ) {
    return { notSegment: value.notSegment };
  }

  return null;
}

/**
 * Parse one reusable segment definition.
 *
 * A segment has a stable kebab-case key and 1–10 atomic predicates combined
 * with explicit all/any semantics. Segment definitions cannot reference other
 * segments, which prevents recursive membership and dependency cycles.
 */
export function parseEvaluationUserSegment(
  value: unknown,
): EvaluationUserSegment | null {
  if (
    !isPlainRecord(value) ||
    !hasOnlyKeys(value, ["key", "conditions", "match"]) ||
    Object.keys(value).length !== 3 ||
    typeof value.key !== "string" ||
    !isEvaluationUserSegmentKey(value.key) ||
    (value.match !== EVALUATION_TARGETING_MATCH.ALL &&
      value.match !== EVALUATION_TARGETING_MATCH.ANY) ||
    !Array.isArray(value.conditions) ||
    value.conditions.length === 0 ||
    value.conditions.length > EVALUATION_USER_SEGMENT_MAX_CONDITIONS
  ) {
    return null;
  }

  const conditions: EvaluationAttributeCondition[] = [];
  for (let conditionIndex = 0; conditionIndex < value.conditions.length; conditionIndex += 1) {
    if (!Object.hasOwn(value.conditions, conditionIndex)) return null;
    const condition = parseEvaluationAttributeCondition(value.conditions[conditionIndex]);
    if (!condition) return null;
    conditions.push(condition);
  }

  return {
    key: value.key,
    conditions,
    match: value.match,
  };
}

/**
 * Parse a dense segment registry and reject duplicate keys.
 * An empty registry is valid; a registry may contain at most 100 segments.
 */
export function parseEvaluationUserSegments(
  value: unknown,
): EvaluationUserSegments | null {
  if (!Array.isArray(value) || value.length > EVALUATION_USER_SEGMENT_MAX_SEGMENTS) {
    return null;
  }

  const segments: EvaluationUserSegment[] = [];
  const keys = new Set<string>();
  for (let segmentIndex = 0; segmentIndex < value.length; segmentIndex += 1) {
    if (!Object.hasOwn(value, segmentIndex)) return null;
    const segment = parseEvaluationUserSegment(value[segmentIndex]);
    if (!segment || keys.has(segment.key)) return null;
    keys.add(segment.key);
    segments.push(segment);
  }

  return segments;
}


/** Persistable, environment-scoped targeting definitions consumed by evaluation. */
export type EvaluationTargetingConfiguration = {
  readonly rules: EvaluationTargetingRules;
  readonly segments: EvaluationUserSegments;
};

/**
 * Parse the complete persisted targeting document.
 *
 * Besides strict nested parsing, all segment references must resolve inside
 * this document. This is the management/storage validation boundary; the
 * lower-level rule evaluator still fails closed for missing references.
 */
export function parseEvaluationTargetingConfiguration(
  value: unknown,
): EvaluationTargetingConfiguration | null {
  if (
    !isPlainRecord(value) ||
    !hasOnlyKeys(value, ["rules", "segments"]) ||
    Object.keys(value).length !== 2
  ) {
    return null;
  }

  const rules = parseEvaluationTargetingRules(value.rules);
  const segments = parseEvaluationUserSegments(value.segments);
  if (!rules || !segments) return null;

  const segmentKeys = new Set(segments.map((segment) => segment.key));
  for (const rule of rules) {
    for (const condition of rule.conditions) {
      if (
        "segment" in condition &&
        !segmentKeys.has(condition.segment)
      ) {
        return null;
      }
      if (
        "notSegment" in condition &&
        !segmentKeys.has(condition.notSegment)
      ) {
        return null;
      }
    }
  }

  return { rules, segments };
}

/**
 * Validate/copy the same bounded flat scalar attribute domain as EVAL-003.
 * undefined represents an omitted attributes object; every other malformed
 * container or invalid key/value causes a null result.
 */
function parseEvaluationSegmentAttributes(
  value: unknown,
): Record<string, EvaluationAttributeValue> | null {
  if (value === undefined) return {};
  if (
    !isPlainRecord(value) ||
    Object.keys(value).length > EVALUATION_CONTEXT_MAX_ATTRIBUTES
  ) {
    return null;
  }

  const attributes: Record<string, EvaluationAttributeValue> = {};
  for (const [key, attributeValue] of Object.entries(value)) {
    if (
      key.length === 0 ||
      key.length > EVALUATION_ATTRIBUTE_KEY_MAX_LENGTH ||
      !EVALUATION_ATTRIBUTE_KEY_PATTERN.test(key) ||
      RESERVED_ATTRIBUTE_KEYS.has(key) ||
      !isEvaluationAttributeValue(attributeValue)
    ) {
      return null;
    }
    attributes[key] = attributeValue;
  }

  return attributes;
}

function evaluateParsedEvaluationUserSegment(
  attributes: Record<string, EvaluationAttributeValue>,
  segment: EvaluationUserSegment,
): boolean {
  return segment.match === EVALUATION_TARGETING_MATCH.ALL
    ? segment.conditions.every((condition) =>
        evaluateEvaluationAttributeCondition(attributes, condition),
      )
    : segment.conditions.some((condition) =>
        evaluateEvaluationAttributeCondition(attributes, condition),
      );
}

/**
 * Evaluate one segment against user attributes.
 *
 * Returns null for an invalid definition or malformed attribute map. The
 * Boolean result is membership; this helper has no external side effects.
 */
export function evaluateEvaluationUserSegment(
  attributes: unknown,
  input: unknown,
): boolean | null {
  const segment = parseEvaluationUserSegment(input);
  const parsedAttributes = parseEvaluationSegmentAttributes(attributes);
  if (!segment || !parsedAttributes) return null;
  return evaluateParsedEvaluationUserSegment(parsedAttributes, segment);
}

function evaluateEvaluationTargetingCondition(
  attributes: unknown,
  condition: EvaluationTargetingCondition,
  segments: ReadonlyMap<string, EvaluationUserSegment>,
): boolean {
  if ("attribute" in condition) {
    return evaluateEvaluationAttributeCondition(attributes, condition);
  }

  const isNegated = "notSegment" in condition;
  const segmentKey = isNegated ? condition.notSegment : condition.segment;
  const segment = segments.get(segmentKey);
  if (!segment) return false;

  const membership = evaluateEvaluationUserSegment(attributes, segment);
  if (membership === null) return false;
  return isNegated ? !membership : membership;
}

