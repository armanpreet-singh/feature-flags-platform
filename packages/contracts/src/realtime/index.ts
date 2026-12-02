/**
 * Versioned, non-sensitive invalidation event carried by the evaluation SSE stream.
 *
 * The event is only a refresh hint. Clients must re-evaluate through POST
 * /evaluation; no flag value, user context, environment identifier, or tenant
 * metadata is sent over the stream.
 */
export const EVALUATION_REFRESH_EVENT_TYPE = "evaluation.refresh" as const;
export const EVALUATION_REFRESH_EVENT_VERSION = 1 as const;

/** The only domain event emitted by the initial evaluation SSE protocol. */
export interface EvaluationRefreshEvent {
  readonly type: typeof EVALUATION_REFRESH_EVENT_TYPE;
  readonly version: typeof EVALUATION_REFRESH_EVENT_VERSION;
}

/** Create the canonical payload used in the SSE data field. */
export function createEvaluationRefreshEvent(): EvaluationRefreshEvent {
  return {
    type: EVALUATION_REFRESH_EVENT_TYPE,
    version: EVALUATION_REFRESH_EVENT_VERSION,
  };
}

function isPlainRecord(value: unknown): value is Record<PropertyKey, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Validate untrusted JSON event data and return a canonical copy.
 *
 * Strict own-key validation prevents consumers from accepting flag values,
 * tenant selectors, credentials, or data outside the refresh-only protocol.
 */
export function parseEvaluationRefreshEvent(
  value: unknown,
): EvaluationRefreshEvent | null {
  if (!isPlainRecord(value)) return null;

  const keys = Reflect.ownKeys(value);
  if (
    keys.length !== 2 ||
    !Object.hasOwn(value, "type") ||
    !Object.hasOwn(value, "version")
  ) {
    return null;
  }

  const typeDescriptor = Object.getOwnPropertyDescriptor(value, "type");
  const versionDescriptor = Object.getOwnPropertyDescriptor(value, "version");
  if (
    !typeDescriptor ||
    !("value" in typeDescriptor) ||
    !typeDescriptor.enumerable ||
    !versionDescriptor ||
    !("value" in versionDescriptor) ||
    !versionDescriptor.enumerable ||
    typeDescriptor.value !== EVALUATION_REFRESH_EVENT_TYPE ||
    versionDescriptor.value !== EVALUATION_REFRESH_EVENT_VERSION
  ) {
    return null;
  }

  return createEvaluationRefreshEvent();
}

export {
  REGION_CONFIGURATION_INVALIDATION_TYPE,
  REGION_CONFIGURATION_INVALIDATION_VERSION,
  classifyRegionConfigurationInvalidation,
  createRegionConfigurationInvalidation,
  parseRegionConfigurationInvalidation,
} from "./region-replication.js";
export type {
  RegionConfigurationInvalidation,
  RegionConfigurationVersion,
  RegionInvalidationDisposition,
} from "./region-replication.js";
