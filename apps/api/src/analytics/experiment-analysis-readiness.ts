export type ExperimentAssumptionStatus =
  | "validated"
  | "failed"
  | "unverifiable"
  | "not_evaluated";

export interface ExperimentAssumptionCheck {
  status: ExperimentAssumptionStatus;
  detail: string;
}

export interface ExperimentAnalysisReadiness {
  status: "descriptive_only";
  inferentialTest: null;
  checks: {
    binarySubjectOutcome: ExperimentAssumptionCheck;
    singleVariantPerSubject: ExperimentAssumptionCheck & {
      crossVariantSubjectCount: string;
    };
    stableAssignment: ExperimentAssumptionCheck;
    sampleRatioMismatch: ExperimentAssumptionCheck;
    subjectIndependence: ExperimentAssumptionCheck;
    multipleComparisons: ExperimentAssumptionCheck;
  };
  blockingReasons: string[];
  limitations: string[];
}

/**
 * Statistical interpretation is intentionally withheld until the product can
 * prove that a subject's assignment and allocation configuration were stable
 * for the full reporting window. EXP-002 computes assignment but does not
 * persist assignments or historical allocation-weight snapshots.
 */
export function assessExperimentAnalysisReadiness(
  crossVariantSubjectCount: string,
): ExperimentAnalysisReadiness {
  let crossVariantSubjects: bigint;
  try {
    crossVariantSubjects = BigInt(crossVariantSubjectCount);
  } catch {
    throw new TypeError("Cross-variant subject count must be a decimal integer string.");
  }
  if (crossVariantSubjects < 0n) {
    throw new RangeError("Cross-variant subject count cannot be negative.");
  }

  const hasCrossVariantSubjects = crossVariantSubjects > 0n;
  const blockingReasons = ["HISTORICAL_ASSIGNMENT_AND_ALLOCATION_NOT_RETAINED"];
  if (hasCrossVariantSubjects) {
    blockingReasons.push("SUBJECT_APPEARS_IN_MULTIPLE_VARIANTS");
  }

  return {
    status: "descriptive_only",
    inferentialTest: null,
    checks: {
      binarySubjectOutcome: {
        status: "validated",
        detail:
          "The reported conversion outcome is binary per distinct exposed subject: at least one matching conversion event versus none.",
      },
      singleVariantPerSubject: {
        status: hasCrossVariantSubjects ? "failed" : "validated",
        crossVariantSubjectCount: crossVariantSubjects.toString(),
        detail: hasCrossVariantSubjects
          ? "At least one pseudonymous subject has exposure events in multiple variants within this report window; variant groups are not disjoint."
          : "No pseudonymous subject was observed in more than one variant within this report window.",
      },
      stableAssignment: {
        status: "unverifiable",
        detail:
          "Experiment assignments are computed, not persisted, and the event does not retain the allocation-weight configuration/version used at exposure time.",
      },
      sampleRatioMismatch: {
        status: "not_evaluated",
        detail:
          "A sample-ratio-mismatch test requires the allocation weights that were in force during the full report window. Current variant weights are not a historical record.",
      },
      subjectIndependence: {
        status: "unverifiable",
        detail:
          "Distinct HMAC subject IDs define the analysis unit, but the event stream cannot establish independence between different subjects or rule out interference.",
      },
      multipleComparisons: {
        status: "not_evaluated",
        detail:
          "No treatment-versus-control hypothesis tests are run, so no multiple-comparison adjustment is applicable.",
      },
    },
    blockingReasons,
    limitations: [
      "No p-values, confidence intervals, statistical-significance labels or causal-effect claims are produced.",
      "Current allocation weights must not be interpreted as the historical allocation used by exposures in the selected date range.",
      "Repeated exposures and conversions are summarized per distinct pseudonymous subject; event counts are operational counts, not independent observations.",
      "A lack of observed cross-variant subjects does not prove randomization stability or independence between subjects.",
      "The report uses exposure events as its cohort and cannot establish whether exposure logging or conversion instrumentation omitted eligible subjects.",
    ],
  };
}
