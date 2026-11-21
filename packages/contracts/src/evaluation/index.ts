/**
 * Stable, environment-scoped Boolean evaluation contract.
 *
 * The evaluation credential (introduced by EVAL-004) identifies the one
 * environment to evaluate against. The request must not select an
 * organization, project, or environment. User context is added in EVAL-003.
 */

export const EVALUATION_FLAG_KEY_MAX_LENGTH = 63;

export const EVALUATION_FLAG_KEY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isEvaluationFlagKey(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= EVALUATION_FLAG_KEY_MAX_LENGTH &&
    EVALUATION_FLAG_KEY_PATTERN.test(value)
  );
}

export const EVALUATION_REASON = {
  CONFIGURED: "CONFIGURED",
  DEFAULT: "DEFAULT",
} as const;

export type EvaluationReason =
  (typeof EVALUATION_REASON)[keyof typeof EVALUATION_REASON];

export interface EvaluationRequest {
  readonly flagKey: string;
}

export interface EvaluationResponse {
  readonly flagKey: string;
  readonly value: boolean;
  readonly reason: EvaluationReason;
}

export function createConfiguredEvaluationResponse(
  flagKey: string,
  value: boolean,
): EvaluationResponse {
  return {
    flagKey,
    value,
    reason: EVALUATION_REASON.CONFIGURED,
  };
}

/**
 * Return the contract's fail-closed value. Use the same DEFAULT reason for an
 * unknown/archived flag and a missing environment config so callers cannot
 * distinguish those lookup cases from the response body.
 */
export function createDefaultEvaluationResponse(
  flagKey: string,
): EvaluationResponse {
  return {
    flagKey,
    value: false,
    reason: EVALUATION_REASON.DEFAULT,
  };
}
