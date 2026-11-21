import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import {
  buildRolloutBucketHashInput,
  getRolloutBucket,
  rolloutBucketFromDigest,
} from "../dist/evaluation/rollout-bucketing.js";

const FLAG_ID = "00000000-0000-4000-8000-000000000001";

const CONFORMANCE_VECTORS = [
  {
    userId: "user-123",
    digest: "dcff0d631c02ffd7fea58127000b875d4da59b23e36b57a40d085d209e163943",
    bucket: 5207,
  },
  {
    userId: "alice",
    digest: "e214c888bdb3470e2c124739eda541f9bad5eca49d4c7f3fc3ec3e816a3c9c32",
    bucket: 7070,
  },
  {
    userId: "josé",
    digest: "e46e3ac0c4312162bed42dcdf1b24dc3999e06cfe937fa1e49616ad3eebb71873",
    bucket: 7554,
  },
];

test("matches the ROLL-001 SHA-256 conformance vectors byte-for-byte", () => {
  for (const vector of CONFORMANCE_VECTORS) {
    const digest = createHash("sha256")
      .update(buildRolloutBucketHashInput(FLAG_ID, vector.userId, 0))
      .digest("hex");

    assert.equal(digest, vector.digest, vector.userId);
    assert.equal(getRolloutBucket(FLAG_ID, vector.userId), vector.bucket);
  }
});

test("keeps assignment stable for the same immutable flag and user", () => {
  for (const vector of CONFORMANCE_VECTORS) {
    const first = getRolloutBucket(FLAG_ID, vector.userId);

    assert.equal(getRolloutBucket(FLAG_ID, vector.userId), first);
    assert.equal(first, vector.bucket);
    assert.ok(Number.isInteger(first));
    assert.ok(first >= 0 && first <= 9_999);
  }
});

test("encodes the retry counter as four unsigned big-endian bytes", () => {
  const preimage = buildRolloutBucketHashInput(FLAG_ID, "alice", 0x01020304);

  assert.deepEqual([...preimage.subarray(-4)], [1, 2, 3, 4]);
  assert.deepEqual(
    [...buildRolloutBucketHashInput(FLAG_ID, "alice", 0).subarray(-4)],
    [0, 0, 0, 0],
  );
});

test("maps accepted digest boundaries and rejects the modulo-bias tail", () => {
  const hashWordSpace = 1n << 64n;
  const bucketCount = 10_000n;
  const acceptanceLimit = hashWordSpace - (hashWordSpace % bucketCount);

  const digestFor = (candidate) => {
    const digest = Buffer.alloc(32);
    digest.writeBigUInt64BE(candidate);
    return digest;
  };

  assert.equal(rolloutBucketFromDigest(digestFor(0n)), 0);
  assert.equal(rolloutBucketFromDigest(digestFor(1n)), 1);
  assert.equal(rolloutBucketFromDigest(digestFor(acceptanceLimit - 1n)), 9_999);
  assert.equal(rolloutBucketFromDigest(digestFor(acceptanceLimit)), null);
  assert.equal(rolloutBucketFromDigest(digestFor(hashWordSpace - 1n)), null);
});

test("requires a full 64-bit candidate before mapping a digest", () => {
  assert.throws(
    () => rolloutBucketFromDigest(Buffer.alloc(7)),
    /at least eight bytes/,
  );
});

test("rejects non-canonical flag IDs and user IDs outside the validated context contract", () => {
  for (const flagId of [
    "00000000-0000-4000-8000-00000000000A",
    "not-a-uuid",
  ]) {
    assert.throws(
      () => getRolloutBucket(flagId, "alice"),
      /canonical lowercase UUID/,
    );
  }

  for (const userId of [
    "",
    " alice",
    "alice ",
    "a".repeat(257),
    "user\n42",
    "\ud800",
  ]) {
    assert.throws(
      () => getRolloutBucket(FLAG_ID, userId),
      /User ID/,
    );
  }
});

test("rejects retry counters outside the unsigned 32-bit range", () => {
  for (const retryCounter of [-1, 1.5, 0x1_0000_0000]) {
    assert.throws(
      () => buildRolloutBucketHashInput(FLAG_ID, "alice", retryCounter),
      /unsigned 32-bit integer/,
    );
  }
});
