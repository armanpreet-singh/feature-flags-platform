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
 * Predicate execution and rule composition are implemented in later RULE
 * chunks; these types make the accepted operator/operand combinations stable
 * across the API and future SDKs.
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
