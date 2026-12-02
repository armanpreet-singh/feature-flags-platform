import assert from "node:assert/strict";
import test from "node:test";

import {
  buildBayesianExperimentAnalysis,
} from "../dist/analytics/experiment-bayesian-analysis.js";

const CONTROL_ID = "10000000-0000-4000-8000-000000000001";
const TREATMENT_ID = "20000000-0000-4000-8000-000000000002";

function variant(
  variantId = CONTROL_ID,
  variantKey = "control",
  exposedSubjectCount = "0",
  convertedSubjectCount = "0",
) {
  return {
    variantId,
    variantKey,
    isControl: variantKey === "control",
    exposedSubjectCount,
    convertedSubjectCount,
  };
}

test("zero observations return the explicit Beta(1,1) prior and its 95% interval", () => {
  const result = buildBayesianExperimentAnalysis([variant()]);
  assert.equal(result.status, "exploratory_only");
  assert.equal(result.model, "beta_binomial");
  assert.equal(result.decisionEligible, false);
  assert.deepEqual(result.prior, {
    distribution: "beta",
    alpha: "1",
    beta: "1",
  });
  assert.equal(result.variants[0].status, "prior_only");
  assert.equal(result.variants[0].posterior.alpha, "1");
  assert.equal(result.variants[0].posterior.beta, "1");
  assert.equal(result.variants[0].posterior.meanConversionRatePercent, "50.00");
  assert.deepEqual(result.variants[0].credibleInterval95Percent, {
    lower: "2.5000",
    upper: "97.5000",
  });
});

test("posterior shapes and mean use distinct-subject binary outcomes", () => {
  const result = buildBayesianExperimentAnalysis([
    variant(CONTROL_ID, "control", "10", "4"),
    variant(TREATMENT_ID, "treatment", "10", "6"),
  ]);
  const [control, treatment] = result.variants;
  assert.equal(control.posterior.alpha, "5");
  assert.equal(control.posterior.beta, "7");
  assert.equal(control.posterior.meanConversionRatePercent, "41.67");
  assert.equal(treatment.posterior.alpha, "7");
  assert.equal(treatment.posterior.beta, "5");
  assert.equal(treatment.posterior.meanConversionRatePercent, "58.33");
  assert.deepEqual(control.credibleInterval95Percent, {
    lower: "16.7488",
    upper: "69.2095",
  });
  for (const arm of result.variants) {
    const interval = arm.credibleInterval95Percent;
    assert.ok(interval);
    assert.ok(Number(interval.lower) < Number(arm.posterior.meanConversionRatePercent));
    assert.ok(Number(interval.upper) > Number(arm.posterior.meanConversionRatePercent));
  }
  assert.equal(result.decisionEligible, false);
  assert.equal(Object.hasOwn(result, "winner"), false);
});

test("all-success Beta posterior credible interval matches its closed form", () => {
  const result = buildBayesianExperimentAnalysis([
    variant(CONTROL_ID, "control", "10", "10"),
  ]);
  const interval = result.variants[0].credibleInterval95Percent;
  assert.ok(interval);
  const expectedLower = (0.025 ** (1 / 11)) * 100;
  const expectedUpper = (0.975 ** (1 / 11)) * 100;
  assert.ok(Math.abs(Number(interval.lower) - expectedLower) < 0.001);
  assert.ok(Math.abs(Number(interval.upper) - expectedUpper) < 0.001);
});

test("zero-success Beta posterior is the reflected all-success interval", () => {
  const zeroSuccess = buildBayesianExperimentAnalysis([
    variant(CONTROL_ID, "control", "10", "0"),
  ]).variants[0].credibleInterval95Percent;
  const allSuccess = buildBayesianExperimentAnalysis([
    variant(CONTROL_ID, "control", "10", "10"),
  ]).variants[0].credibleInterval95Percent;
  assert.ok(zeroSuccess);
  assert.ok(allSuccess);
  assert.ok(Math.abs(Number(zeroSuccess.lower) - (100 - Number(allSuccess.upper))) < 0.001);
  assert.ok(Math.abs(Number(zeroSuccess.upper) - (100 - Number(allSuccess.lower))) < 0.001);
});

test("large BIGINT counts retain exact posterior shapes and mean without a numeric interval", () => {
  const result = buildBayesianExperimentAnalysis([
    variant(CONTROL_ID, "control", "9007199254740993", "4503599627370496"),
  ]);
  const summary = result.variants[0];
  assert.equal(summary.status, "numeric_limit_exceeded");
  assert.equal(summary.posterior.alpha, "4503599627370497");
  assert.equal(summary.posterior.beta, "4503599627370498");
  assert.equal(summary.posterior.meanConversionRatePercent, "50.00");
  assert.equal(summary.credibleInterval95Percent, null);
});

test("invalid counts, impossible outcomes and duplicate variant identities are rejected", () => {
  for (const invalid of ["-1", "+1", "01", "1.0", "1e2", " "]) {
    assert.throws(
      () => buildBayesianExperimentAnalysis([
        variant(CONTROL_ID, "control", invalid, "0"),
      ]),
      /decimal integer string/u,
    );
  }
  assert.throws(
    () => buildBayesianExperimentAnalysis([
      variant(CONTROL_ID, "control", "2", "3"),
    ]),
    /cannot exceed/u,
  );
  assert.throws(
    () => buildBayesianExperimentAnalysis([
      variant(CONTROL_ID, "control"),
      variant(CONTROL_ID, "treatment"),
    ]),
    /identities must be unique/u,
  );
  assert.throws(
    () => buildBayesianExperimentAnalysis([
      variant(CONTROL_ID, "control"),
      variant(TREATMENT_ID, "control"),
    ]),
    /identities must be unique/u,
  );
});
