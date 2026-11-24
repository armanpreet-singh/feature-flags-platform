// Run via `pnpm --filter @feature-flags/api test:evaluation-api`; that script generates Prisma Client and builds Nest before this dist import.
import assert from "node:assert/strict";
import test from "node:test";

import {
  assessExperimentAnalysisReadiness,
} from "../dist/analytics/experiment-analysis-readiness.js";

test("withholds inferential claims when assignment and allocation history are unavailable", () => {
  const readiness = assessExperimentAnalysisReadiness("0");

  assert.equal(readiness.status, "descriptive_only");
  assert.equal(readiness.inferentialTest, null);
  assert.equal(readiness.checks.binarySubjectOutcome.status, "validated");
  assert.equal(readiness.checks.singleVariantPerSubject.status, "validated");
  assert.equal(readiness.checks.singleVariantPerSubject.crossVariantSubjectCount, "0");
  assert.equal(readiness.checks.stableAssignment.status, "unverifiable");
  assert.equal(readiness.checks.sampleRatioMismatch.status, "not_evaluated");
  assert.equal(readiness.checks.subjectIndependence.status, "unverifiable");
  assert.equal(readiness.checks.multipleComparisons.status, "not_evaluated");
  assert.deepEqual(readiness.blockingReasons, [
    "HISTORICAL_ASSIGNMENT_AND_ALLOCATION_NOT_RETAINED",
  ]);
  assert.ok(readiness.limitations.some((item) => item.includes("No p-values")));
});

test("flags a pseudonymous subject exposed in multiple variants", () => {
  const readiness = assessExperimentAnalysisReadiness("3");

  assert.equal(readiness.status, "descriptive_only");
  assert.equal(readiness.checks.singleVariantPerSubject.status, "failed");
  assert.equal(readiness.checks.singleVariantPerSubject.crossVariantSubjectCount, "3");
  assert.deepEqual(readiness.blockingReasons, [
    "HISTORICAL_ASSIGNMENT_AND_ALLOCATION_NOT_RETAINED",
    "SUBJECT_APPEARS_IN_MULTIPLE_VARIANTS",
  ]);
});

test("rejects malformed or negative diagnostic counts", () => {
  assert.throws(
    () => assessExperimentAnalysisReadiness("not-a-count"),
    /decimal integer string/u,
  );
  for (const invalid of ["-1", "+1", "0x1", " 1 ", "01"]) {
    assert.throws(
      () => assessExperimentAnalysisReadiness(invalid),
      /decimal integer string/u,
    );
  }
});
