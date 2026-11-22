import type { EvaluationUserContext } from "../evaluation/index.js";

/**
 * User context supplied for each Boolean flag evaluation.
 *
 * This alias deliberately reuses the validated evaluation contract: callers
 * provide a stable userId and optional shallow scalar attributes. Tenant and
 * environment selectors are not part of the SDK context.
 */
export type FeatureFlagsContext = EvaluationUserContext;

/**
 * Configuration for a client bound to one environment.
 *
 * apiUrl is the API base URL; the client appends the dedicated /evaluation
 * endpoint. credential must be an environment-scoped ff_eval_ credential,
 * never a Better Auth management JWT.
 */
export interface FeatureFlagsClientOptions {
  readonly apiUrl: string;
  readonly credential: string;
}

/**
 * Public Boolean evaluation surface.
 *
 * SDK-004 implements defaultValue for an API DEFAULT response. Transport,
 * authentication, rate-limit and server failures retain explicit error
 * semantics and are not silently converted into the supplied default.
 */
export interface FeatureFlagsClient {
  evaluateBoolean(
    flagKey: string,
    context: FeatureFlagsContext,
    defaultValue: boolean,
  ): Promise<boolean>;
}

/** Signature of the createFeatureFlagsClient factory exported by the SDK. */
export type CreateFeatureFlagsClient = (
  options: FeatureFlagsClientOptions,
) => FeatureFlagsClient;
