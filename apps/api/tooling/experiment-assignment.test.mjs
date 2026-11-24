import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import {
  assignExperimentVariant,
  buildExperimentAssignmentHashInput,
  getExperimentAssignmentBucket,
  selectExperimentVariantForBucket,
} from "../dist/experiments/experiment-assignment.js";

const EXPERIMENT_ID = "00000000-0000-4000-8000-000000000002";
const CONTROL_ID = "00000000-0000-4000-8000-000000000010";
const TREATMENT_ID = "00000000-0000-4000-8000-000000000011";

const CONFORMANCE_VECTORS = [
  {
    experimentId: EXPERIMENT_ID,
    userId: "user-123",
    digest: "3dbfe4234d7fb7063cdf629a1905ccc6611987aba68f5b42266b5c6b21beea71",
    bucket: 3238,
  },
  {
    experimentId: EXPERIMENT_ID,
    userId: "alice",
    digest: "01b11b0cf9fdf8ae9fe83b80ee5437e7634aa57b49055b06791c0198ab4a2a8f",
    bucket: 2606,
  },
  {
    experimentId: "00000000-0000-4000-8000-000000000003",
    userId: "user-123",
    digest: "c672e988aeb5ee9a1efb0239df91922adfc84c41b5b6e877661aa08a361481c7",
    bucket: 8858,
  },
];

const BALANCED_VARIANTS = [
  { id: TREATMENT_ID, key: "treatment", allocationWeight: 5_000, isControl: false },
  { id: CONTROL_ID, key: "control", allocationWeight: 5_000, isControl: true },
];

test("matches versioned SHA-256 experiment assignment vectors byte-for-byte", () => {
  for (const vector of CONFORMANCE_VECTORS) {
    const digest = createHash("sha256")
      .update(buildExperimentAssignmentHashInput(vector.experimentId, vector.userId, 0))
      .digest("hex");
    assert.equal(digest, vector.digest, vector.userId);
    assert.equal(
      getExperimentAssignmentBucket(vector.experimentId, vector.userId),
      vector.bucket,
    );
  }
});

test("encodes the retry counter as four unsigned big-endian bytes", () => {
  const preimage = buildExperimentAssignmentHashInput(EXPERIMENT_ID, "alice", 0x01020304);
  assert.deepEqual([...preimage.subarray(-4)], [1, 2, 3, 4]);
  assert.deepEqual(
    [...buildExperimentAssignmentHashInput(EXPERIMENT_ID, "alice", 0).subarray(-4)],
    [0, 0, 0, 0],
  );
});

test("keeps buckets stable for an experiment/user pair and isolated across experiment IDs", () => {
  const first = getExperimentAssignmentBucket(EXPERIMENT_ID, "user-123");
  assert.equal(getExperimentAssignmentBucket(EXPERIMENT_ID, "user-123"), first);
  assert.equal(first, 3238);
  assert.notEqual(
    first,
    getExperimentAssignmentBucket("00000000-0000-4000-8000-000000000003", "user-123"),
  );
});

test("assigns by stable key order rather than caller or database row order", () => {
  const forward = selectExperimentVariantForBucket(BALANCED_VARIANTS, 3_238);
  const reversed = selectExperimentVariantForBucket([...BALANCED_VARIANTS].reverse(), 3_238);
  assert.equal(forward.key, "control");
  assert.equal(reversed.key, "control");
  assert.equal(forward.id, CONTROL_ID);
  assert.equal(reversed.id, CONTROL_ID);
});

test("uses half-open allocation boundaries without gaps or overlaps", () => {
  const variants = [
    { id: "00000000-0000-4000-8000-000000000012", key: "alpha", allocationWeight: 2_500, isControl: true },
    { id: "00000000-0000-4000-8000-000000000013", key: "beta", allocationWeight: 2_500, isControl: false },
    { id: "00000000-0000-4000-8000-000000000014", key: "gamma", allocationWeight: 5_000, isControl: false },
  ];
  assert.equal(selectExperimentVariantForBucket(variants, 0).key, "alpha");
  assert.equal(selectExperimentVariantForBucket(variants, 2_499).key, "alpha");
  assert.equal(selectExperimentVariantForBucket(variants, 2_500).key, "beta");
  assert.equal(selectExperimentVariantForBucket(variants, 4_999).key, "beta");
  assert.equal(selectExperimentVariantForBucket(variants, 5_000).key, "gamma");
  assert.equal(selectExperimentVariantForBucket(variants, 9_999).key, "gamma");
});

test("assigns the selected variant from the immutable experiment/user bucket", () => {
  assert.deepEqual(assignExperimentVariant(EXPERIMENT_ID, "user-123", BALANCED_VARIANTS), {
    experimentBucket: 3_238,
    variantId: CONTROL_ID,
    variantKey: "control",
  });
  assert.deepEqual(assignExperimentVariant(EXPERIMENT_ID, "bob", BALANCED_VARIANTS), {
    experimentBucket: 9_816,
    variantId: TREATMENT_ID,
    variantKey: "treatment",
  });
});

test("rejects incomplete or invalid allocations instead of defaulting", () => {
  assert.throws(
    () => selectExperimentVariantForBucket(
      [{ ...BALANCED_VARIANTS[0], allocationWeight: 4_999 }, { ...BALANCED_VARIANTS[1], allocationWeight: 5_000 }],
      3_238,
    ),
    /total exactly 10,000/,
  );
  assert.throws(
    () => selectExperimentVariantForBucket(
      [{ ...BALANCED_VARIANTS[0], allocationWeight: 0 }, { ...BALANCED_VARIANTS[1], allocationWeight: 10_000 }],
      3_238,
    ),
    /at least two variants with positive allocation/,
  );
  assert.throws(
    () => selectExperimentVariantForBucket(
      BALANCED_VARIANTS.map((variant) => ({ ...variant, isControl: false })),
      3_238,
    ),
    /exactly one positively allocated control/,
  );
  assert.throws(
    () => selectExperimentVariantForBucket(
      [{ ...BALANCED_VARIANTS[0], id: 7 }, BALANCED_VARIANTS[1]],
      3_238,
    ),
    /allocation configuration is invalid/,
  );
  assert.throws(
    () => selectExperimentVariantForBucket(
      [{ ...BALANCED_VARIANTS[0], id: CONTROL_ID }, BALANCED_VARIANTS[1]],
      3_238,
    ),
    /IDs and keys must be unique/,
  );
});

test("rejects non-canonical experiment IDs and invalid user IDs", () => {
  for (const id of ["00000000-0000-4000-8000-00000000000A", "not-a-uuid"]) {
    assert.throws(() => getExperimentAssignmentBucket(id, "alice"), /canonical lowercase UUID/);
  }
  for (const userId of ["", " alice", "alice ", "a".repeat(257), "user\n42", "\ud800"]) {
    assert.throws(() => getExperimentAssignmentBucket(EXPERIMENT_ID, userId), /User ID/);
  }
});

test("rejects out-of-range buckets and unsigned retry counters", () => {
  for (const bucket of [-1, 10_000, 1.5]) {
    assert.throws(
      () => selectExperimentVariantForBucket(BALANCED_VARIANTS, bucket),
      /integer from 0 to 9999/,
    );
  }
  for (const retryCounter of [-1, 1.5, 0x1_0000_0000]) {
    assert.throws(
      () => buildExperimentAssignmentHashInput(EXPERIMENT_ID, "alice", retryCounter),
      /unsigned 32-bit integer/,
    );
  }
});
