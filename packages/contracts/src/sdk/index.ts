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
 * Minimal structural shape of the standard AbortSignal.
 * A native runtime AbortSignal is accepted without coupling the contracts
 * package to DOM or Node ambient type declarations.
 */
export interface FeatureFlagsAbortSignal {
  readonly aborted: boolean;
}

/** Per-evaluation transport controls. */
export interface FeatureFlagsEvaluationOptions {
  /** Abort this caller's request. A native AbortSignal may be supplied. */
  readonly signal?: FeatureFlagsAbortSignal;
  /** Per-attempt timeout in milliseconds (1–120000; defaults to 5000). */
  readonly timeoutMs?: number;
}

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
 * Successful results are cached per client for a bounded TTL. Concurrent
 * identical calls using default transport options share one request.
 * Runtime failures reject with FeatureFlagsError; none are converted to the
 * caller default.
 */
export interface FeatureFlagsClient {
  evaluateBoolean(
    flagKey: string,
    context: FeatureFlagsContext,
    defaultValue: boolean,
    options?: FeatureFlagsEvaluationOptions,
  ): Promise<boolean>;
}

/** Signature of the createFeatureFlagsClient factory exported by the SDK. */
export type CreateFeatureFlagsClient = (
  options: FeatureFlagsClientOptions,
) => FeatureFlagsClient;
