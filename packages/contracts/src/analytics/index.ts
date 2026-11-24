/**
 * Canonical, privacy-minimized analytics events for Boolean feature flags.
 *
 * These are normalized event contracts, not SDK/API ingestion requests.
 * The ingestion boundary derives organization/project/environment scope from
 * the authenticated evaluation credential and pseudonymizes any subject ID
 * before producing one of these events.
 */
import {
  EVALUATION_REASON,
  isEvaluationFlagKey,
  type EvaluationReason,
} from "@feature-flags/contracts/evaluation";

export const FEATURE_FLAG_ANALYTICS_SCHEMA_VERSION = 1 as const;

export const FEATURE_FLAG_ANALYTICS_EVENT_TYPE = {
  EVALUATED: "feature_flag.evaluated",
  EXPOSED: "feature_flag.exposed",
} as const;

export const EXPERIMENT_ANALYTICS_EVENT_TYPE = {
  EXPOSED: "experiment.exposed",
  CONVERTED: "experiment.converted",
} as const;

export type FeatureFlagAnalyticsEventType =
  | (typeof FEATURE_FLAG_ANALYTICS_EVENT_TYPE)[keyof typeof FEATURE_FLAG_ANALYTICS_EVENT_TYPE]
  | (typeof EXPERIMENT_ANALYTICS_EVENT_TYPE)[keyof typeof EXPERIMENT_ANALYTICS_EVENT_TYPE];

/**
 * Opaque, environment-scoped HMAC-SHA-256 digest. Never place a raw user ID
 * or an unhashed targeting attribute in an analytics event.
 */
export type AnalyticsSubjectId = string;

/** Shared metadata for a normalized, tenant-scoped feature-flag event. */
export interface FeatureFlagAnalyticsEventBase {
  readonly schemaVersion: typeof FEATURE_FLAG_ANALYTICS_SCHEMA_VERSION;
  /** Client- or server-generated UUIDv4 used for ingestion idempotency. */
  readonly eventId: string;
  /** Canonical UTC timestamp with millisecond precision. */
  readonly occurredAt: string;
  readonly flagKey: string;
  /** Omitted when analytics subject-level attribution is not permitted. */
  readonly subjectId?: AnalyticsSubjectId;
}

/** One Boolean evaluation decision made by the evaluation service. */
export interface FeatureFlagEvaluationEvent
  extends FeatureFlagAnalyticsEventBase {
  readonly type: typeof FEATURE_FLAG_ANALYTICS_EVENT_TYPE.EVALUATED;
  readonly value: boolean;
  readonly reason: EvaluationReason;
}

/** An actual product exposure, linked to the evaluation that enabled it. */
export interface FeatureFlagExposureEvent
  extends FeatureFlagAnalyticsEventBase {
  readonly type: typeof FEATURE_FLAG_ANALYTICS_EVENT_TYPE.EXPOSED;
  readonly evaluationEventId: string;
}

export interface ExperimentExposureEvent extends FeatureFlagAnalyticsEventBase {
  readonly type: typeof EXPERIMENT_ANALYTICS_EVENT_TYPE.EXPOSED;
  readonly experimentId: string;
  readonly variantKey: string;
  readonly evaluationEventId: string;
  readonly subjectId: AnalyticsSubjectId;
}

export interface ExperimentConversionEvent extends FeatureFlagAnalyticsEventBase {
  readonly type: typeof EXPERIMENT_ANALYTICS_EVENT_TYPE.CONVERTED;
  readonly experimentId: string;
  readonly variantKey: string;
  readonly conversionKey: string;
  readonly exposureEventId: string;
  readonly subjectId: AnalyticsSubjectId;
}

/** The version-1 analytics event union. */
export type FeatureFlagAnalyticsEvent =
  | FeatureFlagEvaluationEvent
  | FeatureFlagExposureEvent
  | ExperimentExposureEvent
  | ExperimentConversionEvent;

const EVENT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SUBJECT_ID_PATTERN = /^[0-9a-f]{64}$/;
const UTC_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

const EVENT_KEYS = [
  "schemaVersion",
  "eventId",
  "occurredAt",
  "flagKey",
  "subjectId",
  "type",
  "value",
  "reason",
  "evaluationEventId",
  "experimentId",
  "variantKey",
  "conversionKey",
  "exposureEventId",
] as const;

function isPlainRecord(value: unknown): value is Record<PropertyKey, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Copy own enumerable data properties only. Symbols, accessors, inherited
 * values, non-enumerable values and unknown keys are rejected before reads.
 */
function toStrictRecord(value: unknown): Record<string, unknown> | null {
  if (!isPlainRecord(value)) return null;

  const keys = Reflect.ownKeys(value);
  if (
    keys.length > EVENT_KEYS.length ||
    keys.some(
      (key) => typeof key !== "string" || !EVENT_KEYS.includes(key as (typeof EVENT_KEYS)[number]),
    )
  ) {
    return null;
  }

  const record: Record<string, unknown> = Object.create(null) as Record<
    string,
    unknown
  >;

  for (const key of keys) {
    if (typeof key !== "string") return null;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (
      !descriptor ||
      !descriptor.enumerable ||
      !Object.hasOwn(descriptor, "value")
    ) {
      return null;
    }
    record[key] = descriptor.value;
  }

  return record;
}

function hasExactKeys(
  record: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[] = [],
): boolean {
  const keys = Object.keys(record);
  return (
    required.every((key) => Object.hasOwn(record, key)) &&
    keys.every((key) => required.includes(key) || optional.includes(key))
  );
}

function isEventId(value: unknown): value is string {
  return typeof value === "string" && EVENT_ID_PATTERN.test(value);
}

function isUtcTimestamp(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !UTC_TIMESTAMP_PATTERN.test(value)
  ) {
    return false;
  }

  const epoch = Date.parse(value);
  return Number.isFinite(epoch) && new Date(epoch).toISOString() === value;
}

function isEvaluationReason(value: unknown): value is EvaluationReason {
  return (
    typeof value === "string" &&
    Object.values(EVALUATION_REASON).some((reason) => reason === value)
  );
}

function readSubjectId(
  record: Record<string, unknown>,
): AnalyticsSubjectId | undefined | null {
  if (!Object.hasOwn(record, "subjectId")) return undefined;
  const value = record.subjectId;
  return typeof value === "string" && SUBJECT_ID_PATTERN.test(value)
    ? value
    : null;
}

/**
 * Strictly parse an untrusted version-1 analytics event.
 *
 * The parser returns a fresh canonical object. It rejects any user context,
 * raw identity, credential, network metadata, tenant selector or other field
 * not explicitly included in the event contract.
 */
export function parseFeatureFlagAnalyticsEvent(
  input: unknown,
): FeatureFlagAnalyticsEvent | null {
  const record = toStrictRecord(input);
  if (
    !record ||
    record.schemaVersion !== FEATURE_FLAG_ANALYTICS_SCHEMA_VERSION ||
    !isEventId(record.eventId) ||
    !isUtcTimestamp(record.occurredAt) ||
    typeof record.flagKey !== "string" ||
    !isEvaluationFlagKey(record.flagKey)
  ) {
    return null;
  }

  const subjectId = readSubjectId(record);
  if (subjectId === null) return null;

  if (record.type === FEATURE_FLAG_ANALYTICS_EVENT_TYPE.EVALUATED) {
    if (
      !hasExactKeys(
        record,
        [
          "schemaVersion",
          "eventId",
          "occurredAt",
          "flagKey",
          "type",
          "value",
          "reason",
        ],
        ["subjectId"],
      ) ||
      typeof record.value !== "boolean" ||
      !isEvaluationReason(record.reason)
    ) {
      return null;
    }

    return {
      schemaVersion: FEATURE_FLAG_ANALYTICS_SCHEMA_VERSION,
      eventId: record.eventId,
      occurredAt: record.occurredAt,
      flagKey: record.flagKey,
      type: FEATURE_FLAG_ANALYTICS_EVENT_TYPE.EVALUATED,
      value: record.value,
      reason: record.reason,
      ...(subjectId === undefined ? {} : { subjectId }),
    };
  }

  if (record.type === FEATURE_FLAG_ANALYTICS_EVENT_TYPE.EXPOSED) {
    if (
      !hasExactKeys(
        record,
        ["schemaVersion", "eventId", "occurredAt", "flagKey", "type", "evaluationEventId"],
        ["subjectId"],
      ) ||
      !isEventId(record.evaluationEventId) ||
      record.evaluationEventId === record.eventId
    ) return null;

    return {
      schemaVersion: FEATURE_FLAG_ANALYTICS_SCHEMA_VERSION,
      eventId: record.eventId,
      occurredAt: record.occurredAt,
      flagKey: record.flagKey,
      type: FEATURE_FLAG_ANALYTICS_EVENT_TYPE.EXPOSED,
      evaluationEventId: record.evaluationEventId,
      ...(subjectId === undefined ? {} : { subjectId }),
    };
  }

  if (record.type === EXPERIMENT_ANALYTICS_EVENT_TYPE.EXPOSED) {
    if (
      !hasExactKeys(record, ["schemaVersion", "eventId", "occurredAt", "flagKey", "type", "experimentId", "variantKey", "evaluationEventId", "subjectId"]) ||
      !isEventId(record.experimentId) ||
      typeof record.variantKey !== "string" ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(record.variantKey) ||
      !isEventId(record.evaluationEventId) ||
      record.evaluationEventId === record.eventId ||
      typeof subjectId !== "string"
    ) return null;

    return {
      schemaVersion: FEATURE_FLAG_ANALYTICS_SCHEMA_VERSION,
      eventId: record.eventId,
      occurredAt: record.occurredAt,
      flagKey: record.flagKey,
      type: EXPERIMENT_ANALYTICS_EVENT_TYPE.EXPOSED,
      experimentId: record.experimentId,
      variantKey: record.variantKey,
      evaluationEventId: record.evaluationEventId,
      subjectId,
    };
  }

  if (record.type === EXPERIMENT_ANALYTICS_EVENT_TYPE.CONVERTED) {
    if (
      !hasExactKeys(record, ["schemaVersion", "eventId", "occurredAt", "flagKey", "type", "experimentId", "variantKey", "conversionKey", "exposureEventId", "subjectId"]) ||
      !isEventId(record.experimentId) ||
      typeof record.variantKey !== "string" ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(record.variantKey) ||
      typeof record.conversionKey !== "string" ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(record.conversionKey) ||
      !isEventId(record.exposureEventId) ||
      record.exposureEventId === record.eventId ||
      typeof subjectId !== "string"
    ) return null;

    return {
      schemaVersion: FEATURE_FLAG_ANALYTICS_SCHEMA_VERSION,
      eventId: record.eventId,
      occurredAt: record.occurredAt,
      flagKey: record.flagKey,
      type: EXPERIMENT_ANALYTICS_EVENT_TYPE.CONVERTED,
      experimentId: record.experimentId,
      variantKey: record.variantKey,
      conversionKey: record.conversionKey,
      exposureEventId: record.exposureEventId,
      subjectId,
    };
  }

  return null;
}
