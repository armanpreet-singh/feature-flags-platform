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


const MAX_POSTGRES_BIGINT = 9_223_372_036_854_775_807n;
const DECIMAL_COUNTER_PATTERN = /^(0|[1-9][0-9]*)$/u;

export const REGION_CONFIGURATION_INVALIDATION_TYPE =
  "region.configuration.invalidate" as const;
export const REGION_CONFIGURATION_INVALIDATION_VERSION = 1 as const;

/**
 * Internal broker envelope. The environment scope is the broker topic/key and
 * is deliberately not duplicated in the payload. This is not an SDK/SSE event.
 */
export interface RegionConfigurationInvalidation {
  readonly type: typeof REGION_CONFIGURATION_INVALIDATION_TYPE;
  readonly version: typeof REGION_CONFIGURATION_INVALIDATION_VERSION;
  readonly writerEpoch: string;
  readonly revision: string;
}

export interface RegionConfigurationVersion {
  readonly writerEpoch: string;
  readonly revision: string;
}

export type RegionInvalidationDisposition =
  | {
      readonly action: "ignore";
      readonly reason: "duplicate_or_stale";
    }
  | {
      readonly action: "wait_for_replica";
      readonly required: RegionConfigurationVersion;
      readonly available: RegionConfigurationVersion;
    }
  | {
      readonly action: "publish_refresh";
      readonly version: RegionConfigurationVersion;
    }
  | {
      readonly action: "resynchronize";
      readonly version: RegionConfigurationVersion;
      readonly reason: "revision_gap" | "writer_epoch_changed";
      /** Number of same-epoch invalidations skipped before this message. */
      readonly skippedRevisions: string;
    };

function parseCounter(value: unknown, field: string): bigint {
  if (typeof value !== "string" || !DECIMAL_COUNTER_PATTERN.test(value)) {
    throw new TypeError(field + " must be a non-negative decimal integer string.");
  }
  const parsed = BigInt(value);
  if (parsed > MAX_POSTGRES_BIGINT) {
    throw new RangeError(field + " exceeds the PostgreSQL BIGINT range.");
  }
  return parsed;
}

function validateVersion(
  value: RegionConfigurationVersion,
  field: string,
  allowZero: boolean,
): { writerEpoch: bigint; revision: bigint } {
  if (
    typeof value !== "object" ||
    value === null ||
    typeof value.writerEpoch !== "string" ||
    typeof value.revision !== "string"
  ) {
    throw new TypeError(field + " must contain decimal-string writerEpoch and revision.");
  }
  const writerEpoch = parseCounter(value.writerEpoch, field + " writerEpoch");
  const revision = parseCounter(value.revision, field + " revision");
  if (!allowZero && (writerEpoch === 0n || revision === 0n)) {
    throw new RangeError(field + " writerEpoch and revision must be positive.");
  }
  return { writerEpoch, revision };
}

function compareVersion(
  left: { writerEpoch: bigint; revision: bigint },
  right: { writerEpoch: bigint; revision: bigint },
): number {
  if (left.writerEpoch < right.writerEpoch) return -1;
  if (left.writerEpoch > right.writerEpoch) return 1;
  if (left.revision < right.revision) return -1;
  if (left.revision > right.revision) return 1;
  return 0;
}

function isPlainRecord(value: unknown): value is Record<PropertyKey, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Create a canonical internal invalidation envelope. */
export function createRegionConfigurationInvalidation(
  version: RegionConfigurationVersion,
): RegionConfigurationInvalidation {
  validateVersion(version, "Region invalidation", false);
  return {
    type: REGION_CONFIGURATION_INVALIDATION_TYPE,
    version: REGION_CONFIGURATION_INVALIDATION_VERSION,
    writerEpoch: version.writerEpoch,
    revision: version.revision,
  };
}

/**
 * Parse an untrusted broker envelope and return a canonical copy.
 *
 * Strict own-key/data-property checks prevent accidental transport of tenant
 * selectors, flag values, credentials or other configuration content.
 */
export function parseRegionConfigurationInvalidation(
  value: unknown,
): RegionConfigurationInvalidation | null {
  if (!isPlainRecord(value)) return null;
  const keys = Reflect.ownKeys(value);
  if (
    keys.length !== 4 ||
    !Object.hasOwn(value, "type") ||
    !Object.hasOwn(value, "version") ||
    !Object.hasOwn(value, "writerEpoch") ||
    !Object.hasOwn(value, "revision")
  ) {
    return null;
  }

  const descriptors = ["type", "version", "writerEpoch", "revision"].map(
    (key) => Object.getOwnPropertyDescriptor(value, key),
  );
  if (
    descriptors.some(
      (descriptor) =>
        !descriptor ||
        !("value" in descriptor) ||
        !descriptor.enumerable,
    )
  ) {
    return null;
  }

  const [type, version, writerEpoch, revision] = descriptors.map(
    (descriptor) => descriptor && "value" in descriptor
      ? descriptor.value
      : undefined,
  );
  if (
    type !== REGION_CONFIGURATION_INVALIDATION_TYPE ||
    version !== REGION_CONFIGURATION_INVALIDATION_VERSION
  ) {
    return null;
  }

  try {
    return createRegionConfigurationInvalidation({
      writerEpoch: writerEpoch as string,
      revision: revision as string,
    });
  } catch {
    return null;
  }
}

/**
 * Fence regional refresh delivery against the replica's applied version.
 *
 * Broker delivery may be duplicated, delayed or reordered. A region ignores
 * messages at/below its published watermark, waits until its replica has
 * replayed the message version, and requests a full local snapshot recovery
 * after a revision gap or writer-epoch change. The envelope itself carries no
 * configuration delta: the regional reader always fetches authoritative state.
 */
export function classifyRegionConfigurationInvalidation(
  lastPublished: RegionConfigurationVersion,
  incoming: RegionConfigurationVersion,
  replicaApplied: RegionConfigurationVersion,
): RegionInvalidationDisposition {
  const last = validateVersion(lastPublished, "Last published version", true);
  const next = validateVersion(incoming, "Incoming version", false);
  const replica = validateVersion(replicaApplied, "Replica applied version", true);

  if (compareVersion(next, last) <= 0) {
    return {
      action: "ignore",
      reason: "duplicate_or_stale",
    };
  }

  if (compareVersion(replica, next) < 0) {
    return {
      action: "wait_for_replica",
      required: {
        writerEpoch: incoming.writerEpoch,
        revision: incoming.revision,
      },
      available: {
        writerEpoch: replicaApplied.writerEpoch,
        revision: replicaApplied.revision,
      },
    };
  }

  let recovery: "none" | "revision_gap" | "writer_epoch_changed" = "none";
  let skippedRevisions = 0n;

  if (next.writerEpoch > last.writerEpoch) {
    recovery = "writer_epoch_changed";
  } else if (next.revision > last.revision + 1n) {
    recovery = "revision_gap";
    skippedRevisions = next.revision - last.revision - 1n;
  }

  const version = {
    writerEpoch: incoming.writerEpoch,
    revision: incoming.revision,
  };
  if (recovery !== "none") {
    return {
      action: "resynchronize",
      version,
      reason: recovery,
      skippedRevisions: skippedRevisions.toString(),
    };
  }
  return {
    action: "publish_refresh",
    version,
  };
}
