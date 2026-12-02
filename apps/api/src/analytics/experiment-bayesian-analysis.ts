const MAX_CREDIBLE_INTERVAL_SUBJECTS = 1_000_000n;
const DECIMAL_INTEGER_PATTERN = /^(0|[1-9][0-9]*)$/u;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const VARIANT_KEY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const LANCZOS_COEFFICIENTS = [
  676.5203681218851,
  -1259.1392167224028,
  771.3234287776531,
  -176.6150291621406,
  12.507343278686905,
  -0.13857109526572012,
  9.984369578019572e-6,
  1.5056327351493116e-7,
];

export interface BayesianExperimentVariantInput {
  readonly variantId: string;
  readonly variantKey: string;
  readonly isControl: boolean;
  readonly exposedSubjectCount: string;
  readonly convertedSubjectCount: string;
}

export interface BayesianExperimentVariantSummary {
  readonly variantId: string;
  readonly variantKey: string;
  readonly isControl: boolean;
  readonly status: "prior_only" | "estimated" | "numeric_limit_exceeded";
  readonly exposedSubjectCount: string;
  readonly convertedSubjectCount: string;
  readonly posterior: {
    readonly distribution: "beta";
    readonly alpha: string;
    readonly beta: string;
    readonly meanConversionRatePercent: string;
  };
  readonly credibleInterval95Percent: {
    readonly lower: string;
    readonly upper: string;
  } | null;
}

export interface BayesianExperimentAnalysis {
  readonly status: "exploratory_only";
  readonly model: "beta_binomial";
  readonly decisionEligible: false;
  readonly prior: {
    readonly distribution: "beta";
    readonly alpha: "1";
    readonly beta: "1";
  };
  readonly variants: readonly BayesianExperimentVariantSummary[];
  readonly limitations: readonly string[];
}

function parseCount(value: unknown, field: string): bigint {
  if (typeof value !== "string" || !DECIMAL_INTEGER_PATTERN.test(value)) {
    throw new TypeError(field + " must be a non-negative decimal integer string.");
  }
  return BigInt(value);
}

function formatPercentRatio(numerator: bigint, denominator: bigint): string {
  if (denominator <= 0n || numerator < 0n || numerator > denominator) {
    throw new RangeError("Posterior conversion ratio is invalid.");
  }
  const hundredths = (numerator * 10_000n + denominator / 2n) / denominator;
  return String(hundredths / 100n) + "." +
    (hundredths % 100n).toString().padStart(2, "0");
}

/** Lanczos log-gamma approximation for positive values. */
function logGamma(value: number): number {
  let z = value - 1;
  let sum = 0.99999999999980993;
  for (let index = 0; index < LANCZOS_COEFFICIENTS.length; index += 1) {
    sum += LANCZOS_COEFFICIENTS[index]! / (z + index + 1);
  }
  const t = z + LANCZOS_COEFFICIENTS.length - 0.5;
  return (
    0.9189385332046727 +
    (z + 0.5) * Math.log(t) -
    t +
    Math.log(sum)
  );
}

function betaContinuedFraction(a: number, b: number, x: number): number {
  const maxIterations = 1_000;
  const epsilon = 3e-14;
  const minimum = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < minimum) d = minimum;
  d = 1 / d;
  let result = d;

  for (let iteration = 1; iteration <= maxIterations; iteration += 1) {
    const twice = 2 * iteration;
    let coefficient =
      (iteration * (b - iteration) * x) /
      ((qam + twice) * (a + twice));
    d = 1 + coefficient * d;
    if (Math.abs(d) < minimum) d = minimum;
    c = 1 + coefficient / c;
    if (Math.abs(c) < minimum) c = minimum;
    d = 1 / d;
    result *= d * c;

    coefficient =
      (-(a + iteration) * (qab + iteration) * x) /
      ((a + twice) * (qap + twice));
    d = 1 + coefficient * d;
    if (Math.abs(d) < minimum) d = minimum;
    c = 1 + coefficient / c;
    if (Math.abs(c) < minimum) c = minimum;
    d = 1 / d;
    const delta = d * c;
    result *= delta;
    if (Math.abs(delta - 1) <= epsilon) return result;
  }

  throw new Error("Bayesian credible interval calculation did not converge.");
}

function regularizedIncompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const logFactor =
    logGamma(a + b) -
    logGamma(a) -
    logGamma(b) +
    a * Math.log(x) +
    b * Math.log1p(-x);
  const factor = Math.exp(logFactor);

  if (x < (a + 1) / (a + b + 2)) {
    return (factor * betaContinuedFraction(a, b, x)) / a;
  }
  return 1 - (factor * betaContinuedFraction(b, a, 1 - x)) / b;
}

function inverseRegularizedIncompleteBeta(
  probability: number,
  a: number,
  b: number,
): number {
  let lower = 0;
  let upper = 1;
  for (let iteration = 0; iteration < 90; iteration += 1) {
    const midpoint = (lower + upper) / 2;
    if (regularizedIncompleteBeta(midpoint, a, b) < probability) {
      lower = midpoint;
    } else {
      upper = midpoint;
    }
  }
  return (lower + upper) / 2;
}

function formatIntervalPercent(value: number): string {
  return (value * 100).toFixed(4);
}

function credibleInterval95(
  alpha: bigint,
  beta: bigint,
): { lower: string; upper: string } {
  // The numerical CDF uses IEEE-754. Above the explicit subject cap we retain
  // exact posterior shapes and mean, but do not imply interval precision.
  const alphaNumber = Number(alpha);
  const betaNumber = Number(beta);
  const lower = inverseRegularizedIncompleteBeta(0.025, alphaNumber, betaNumber);
  const upper = inverseRegularizedIncompleteBeta(0.975, alphaNumber, betaNumber);
  return {
    lower: formatIntervalPercent(lower),
    upper: formatIntervalPercent(upper),
  };
}

/**
 * Produce independent Beta(1,1)-prior summaries for each variant.
 *
 * Observations are distinct exposed subjects with a binary outcome (at least
 * one attributed conversion versus none). This deliberately does not compare
 * arms or claim decision-grade inference: assignment history, allocation
 * snapshots and inter-subject independence are not available in the event log.
 */
export function buildBayesianExperimentAnalysis(
  variants: readonly BayesianExperimentVariantInput[],
): BayesianExperimentAnalysis {
  if (!Array.isArray(variants)) {
    throw new TypeError("Experiment variants must be an array.");
  }

  const ids = new Set<string>();
  const keys = new Set<string>();
  const summaries = variants.map((variant) => {
    if (
      typeof variant !== "object" ||
      variant === null ||
      typeof variant.variantId !== "string" ||
      !UUID_PATTERN.test(variant.variantId) ||
      typeof variant.variantKey !== "string" ||
      !VARIANT_KEY_PATTERN.test(variant.variantKey) ||
      typeof variant.isControl !== "boolean"
    ) {
      throw new TypeError("Experiment Bayesian variant identity is invalid.");
    }
    if (ids.has(variant.variantId) || keys.has(variant.variantKey)) {
      throw new TypeError("Experiment Bayesian variant identities must be unique.");
    }
    ids.add(variant.variantId);
    keys.add(variant.variantKey);

    const exposedSubjects = parseCount(
      variant.exposedSubjectCount,
      "Exposed subject count",
    );
    const convertedSubjects = parseCount(
      variant.convertedSubjectCount,
      "Converted subject count",
    );
    if (convertedSubjects > exposedSubjects) {
      throw new RangeError("Converted subjects cannot exceed exposed subjects.");
    }

    const alpha = convertedSubjects + 1n;
    const beta = exposedSubjects - convertedSubjects + 1n;
    const posteriorMean = formatPercentRatio(alpha, alpha + beta);
    const intervalAvailable =
      exposedSubjects <= MAX_CREDIBLE_INTERVAL_SUBJECTS;
    const credibleIntervalPercent = intervalAvailable
      ? credibleInterval95(alpha, beta)
      : null;

    return {
      variantId: variant.variantId,
      variantKey: variant.variantKey,
      isControl: variant.isControl,
      status: exposedSubjects === 0n
        ? "prior_only" as const
        : intervalAvailable
          ? "estimated" as const
          : "numeric_limit_exceeded" as const,
      exposedSubjectCount: exposedSubjects.toString(),
      convertedSubjectCount: convertedSubjects.toString(),
      posterior: {
        distribution: "beta" as const,
        alpha: alpha.toString(),
        beta: beta.toString(),
        meanConversionRatePercent: posteriorMean,
      },
      credibleInterval95Percent: credibleIntervalPercent,
    };
  });

  return {
    status: "exploratory_only",
    model: "beta_binomial",
    decisionEligible: false,
    prior: {
      distribution: "beta",
      alpha: "1",
      beta: "1",
    },
    variants: summaries,
    limitations: [
      "Each variant uses an independent Beta(1,1) prior; this prior is explicit, fixed and not calibrated from historical platform data.",
      "Each observation is one distinct exposed subject with a binary outcome (at least one matching conversion versus none); repeated events from one subject are not independent observations.",
      "The model assumes independent subject outcomes within each variant; the available event data cannot establish independence or rule out interference.",
      "Historical assignment and allocation snapshots are not retained, so stable assignment and the allocation process over the full report window remain unverifiable.",
      "The summaries are exploratory and conditional on the observed exposure cohort; they do not establish causality, treatment superiority or a ship/stop decision.",
      "No between-variant winner probability, p-value, frequentist confidence interval or statistical-significance claim is calculated; multiple-comparison adjustment is not performed.",
      "Credible intervals are omitted above 1,000,000 exposed subjects per variant because this implementation's numerical quantile calculation is intentionally bounded; exact posterior shapes and means are still returned.",
    ],
  };
}
