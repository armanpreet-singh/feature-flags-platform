import { createHash } from "node:crypto";

import { EVALUATION_USER_ID_MAX_LENGTH } from "@feature-flags/contracts/evaluation";

const ROLLOUT_BUCKET_VERSION = "feature-flags/rollout-bucket/v1";
const ROLLOUT_BUCKET_VERSION_BYTES = Buffer.from(ROLLOUT_BUCKET_VERSION, "ascii");
const NULL_BYTE = Buffer.from([0]);
const BUCKET_COUNT = 10_000n;
const UINT64_SPACE = 1n << 64n;
const ACCEPTED_HASH_LIMIT = UINT64_SPACE - (UINT64_SPACE % BUCKET_COUNT);
const MAX_RETRY_COUNTER = 0xffff_ffff;
const CANONICAL_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CONTROL_CHARACTERS_PATTERN = /[\u0000-\u001f\u007f]/u;

/**
 * Build the byte-exact v1 SHA-256 preimage. Exported so conformance tests and
 * future language ports can verify the exact bytes, including retry encoding.
 */
export function buildRolloutBucketHashInput(
  flagId: string,
  userId: string,
  retryCounter = 0,
): Buffer {
  if (!CANONICAL_UUID_PATTERN.test(flagId)) {
    throw new TypeError("Feature flag ID must be a canonical lowercase UUID.");
  }

  if (
    typeof userId !== "string" ||
    userId.length === 0 ||
    userId.length > EVALUATION_USER_ID_MAX_LENGTH ||
    userId.trim() !== userId ||
    CONTROL_CHARACTERS_PATTERN.test(userId)
  ) {
    throw new TypeError("User ID must satisfy the validated evaluation context contract.");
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
    ROLLOUT_BUCKET_VERSION_BYTES,
    NULL_BYTE,
    Buffer.from(flagId, "ascii"),
    NULL_BYTE,
    userIdBytes,
    NULL_BYTE,
    counterBytes,
  ]);
}

/**
 * Convert the first eight digest bytes into an unbiased bucket.
 *
 * A null result signals the rejection-sampling case and requires hashing the
 * next retry counter. The full digest is accepted to keep the contract
 * explicit while only its first 64 bits are used.
 */
export function rolloutBucketFromDigest(digest: Uint8Array): number | null {
  if (!(digest instanceof Uint8Array) || digest.byteLength < 8) {
    throw new TypeError("SHA-256 digest must contain at least eight bytes.");
  }

  const candidate = Buffer.from(digest).readBigUInt64BE(0);
  if (candidate >= ACCEPTED_HASH_LIMIT) {
    return null;
  }

  return Number(candidate % BUCKET_COUNT);
}

/**
 * Return the stable 0–9999 bucket for one immutable flag/user pair.
 *
 * The environment, percentage, attributes and time are intentionally absent
 * from the inputs, so assignment remains stable across environments and
 * process restarts. The caller must pass the persisted feature-flag UUID and
 * the userId already validated by parseEvaluationRequest().
 */
export function getRolloutBucket(flagId: string, userId: string): number {
  for (let retryCounter = 0; retryCounter <= MAX_RETRY_COUNTER; retryCounter += 1) {
    const digest = createHash("sha256")
      .update(buildRolloutBucketHashInput(flagId, userId, retryCounter))
      .digest();
    const bucket = rolloutBucketFromDigest(digest);

    if (bucket !== null) {
      return bucket;
    }
  }

  throw new Error("Unable to derive a rollout bucket within the v1 retry-counter range.");
}
