import { createHash } from "node:crypto";

import { EVALUATION_USER_ID_MAX_LENGTH } from "@feature-flags/contracts/evaluation";
import { rolloutBucketFromDigest } from "../evaluation/rollout-bucketing.js";

export const EXPERIMENT_ALLOCATION_BASIS_POINTS = 10_000;

const EXPERIMENT_ASSIGNMENT_VERSION = "feature-flags/experiment-assignment/v1";
const EXPERIMENT_ASSIGNMENT_VERSION_BYTES = Buffer.from(
  EXPERIMENT_ASSIGNMENT_VERSION,
  "ascii",
);
const NULL_BYTE = Buffer.from([0]);
const MAX_RETRY_COUNTER = 0xffff_ffff;
const CANONICAL_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const VARIANT_KEY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CONTROL_CHARACTERS_PATTERN = /[\u0000-\u001f\u007f]/u;

export interface ExperimentAllocationVariant {
  readonly id: string;
  readonly key: string;
  readonly allocationWeight: number;
  readonly isControl: boolean;
}

export interface ExperimentVariantAssignment {
  readonly experimentBucket: number;
  readonly variantId: string;
  readonly variantKey: string;
}

/** Build the byte-exact v1 experiment/user hash preimage. */
export function buildExperimentAssignmentHashInput(
  experimentId: string,
  userId: string,
  retryCounter = 0,
): Buffer {
  if (!CANONICAL_UUID_PATTERN.test(experimentId)) {
    throw new TypeError("Experiment ID must be a canonical lowercase UUID.");
  }

  if (
    typeof userId !== "string" ||
    userId.length === 0 ||
    userId.length > EVALUATION_USER_ID_MAX_LENGTH ||
    userId.trim() !== userId ||
    CONTROL_CHARACTERS_PATTERN.test(userId)
  ) {
    throw new TypeError(
      "User ID must satisfy the validated evaluation context contract.",
    );
  }

  const userIdBytes = Buffer.from(userId, "utf8");
  if (userIdBytes.toString("utf8") !== userId) {
    throw new TypeError("User ID must contain valid Unicode scalar values.");
  }

  if (
    !Number.isInteger(retryCounter) ||
    retryCounter < 0 ||
    retryCounter > MAX_RETRY_COUNTER
  ) {
    throw new RangeError("Retry counter must be an unsigned 32-bit integer.");
  }

  const counterBytes = Buffer.alloc(4);
  counterBytes.writeUInt32BE(retryCounter);

  return Buffer.concat([
    EXPERIMENT_ASSIGNMENT_VERSION_BYTES,
    NULL_BYTE,
    Buffer.from(experimentId, "ascii"),
    NULL_BYTE,
    userIdBytes,
    NULL_BYTE,
    counterBytes,
  ]);
}

/**
 * Return a stable, unbiased 0–9,999 bucket for an experiment/user pair.
 * Environment, flag, variants, weights, attributes and time are not hash inputs.
 */
export function getExperimentAssignmentBucket(
  experimentId: string,
  userId: string,
): number {
  for (
    let retryCounter = 0;
    retryCounter <= MAX_RETRY_COUNTER;
    retryCounter += 1
  ) {
    const digest = createHash("sha256")
      .update(buildExperimentAssignmentHashInput(experimentId, userId, retryCounter))
      .digest();
    const bucket = rolloutBucketFromDigest(digest);
    if (bucket !== null) return bucket;
  }

  throw new Error(
    "Unable to derive an experiment bucket within the v1 retry-counter range.",
  );
}

function compareVariantKeys(
  left: ExperimentAllocationVariant,
  right: ExperimentAllocationVariant,
): number {
  if (left.key < right.key) return -1;
  if (left.key > right.key) return 1;
  return 0;
}

/**
 * Select a variant using integer basis points (10,000 = 100%). Variant keys
 * provide a deterministic order independent of database result ordering.
 * Assignable allocations require two positive arms, one positive control,
 * and an exact 10,000-point total.
 */
export function selectExperimentVariantForBucket(
  variants: readonly ExperimentAllocationVariant[],
  bucket: number,
): ExperimentAllocationVariant {
  if (
    !Number.isInteger(bucket) ||
    bucket < 0 ||
    bucket >= EXPERIMENT_ALLOCATION_BASIS_POINTS
  ) {
    throw new RangeError("Experiment bucket must be an integer from 0 to 9999.");
  }

  if (!Array.isArray(variants) || variants.length < 2) {
    throw new TypeError("An assignable experiment requires at least two variants.");
  }

  const ids = new Set<string>();
  const keys = new Set<string>();
  let totalWeight = 0;
  let positiveWeightCount = 0;
  let positiveControlCount = 0;

  for (const variant of variants) {
    if (
      typeof variant !== "object" ||
      variant === null ||
      typeof variant.id !== "string" ||
      !CANONICAL_UUID_PATTERN.test(variant.id) ||
      typeof variant.key !== "string" ||
      !VARIANT_KEY_PATTERN.test(variant.key) ||
      !Number.isInteger(variant.allocationWeight) ||
      variant.allocationWeight < 0 ||
      variant.allocationWeight > EXPERIMENT_ALLOCATION_BASIS_POINTS ||
      typeof variant.isControl !== "boolean"
    ) {
      throw new TypeError("Experiment variant allocation configuration is invalid.");
    }

    if (ids.has(variant.id) || keys.has(variant.key)) {
      throw new TypeError("Experiment variant IDs and keys must be unique.");
    }
    ids.add(variant.id);
    keys.add(variant.key);

    totalWeight += variant.allocationWeight;
    if (variant.allocationWeight > 0) {
      positiveWeightCount += 1;
      if (variant.isControl) positiveControlCount += 1;
    }
  }

  if (totalWeight !== EXPERIMENT_ALLOCATION_BASIS_POINTS) {
    throw new TypeError(
      "Experiment variant allocation weights must total exactly 10,000 basis points.",
    );
  }
  if (positiveWeightCount < 2) {
    throw new TypeError(
      "An assignable experiment requires at least two variants with positive allocation.",
    );
  }
  if (positiveControlCount !== 1) {
    throw new TypeError(
      "An assignable experiment requires exactly one positively allocated control variant.",
    );
  }

  const orderedVariants = [...variants].sort(compareVariantKeys);
  let allocationEnd = 0;
  for (const variant of orderedVariants) {
    allocationEnd += variant.allocationWeight;
    if (bucket < allocationEnd) return variant;
  }

  throw new Error("Experiment bucket did not resolve to a variant.");
}

/** Compute an assignment in memory; no subject-level assignment is persisted. */
export function assignExperimentVariant(
  experimentId: string,
  userId: string,
  variants: readonly ExperimentAllocationVariant[],
): ExperimentVariantAssignment {
  const experimentBucket = getExperimentAssignmentBucket(experimentId, userId);
  const variant = selectExperimentVariantForBucket(variants, experimentBucket);

  return {
    experimentBucket,
    variantId: variant.id,
    variantKey: variant.key,
  };
}
