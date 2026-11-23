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

/** Controls for a long-lived, environment-scoped refresh subscription. */
export interface FeatureFlagsRefreshSubscriptionOptions {
  /** Abort and close this subscription. */
  readonly signal?: FeatureFlagsAbortSignal;
  /** Receives terminal subscription failures with sanitized error metadata. */
  readonly onError?: (error: Error) => void;
}

/** Handle for a refresh subscription. Closing it prevents all future reconnects. */
export interface FeatureFlagsRefreshSubscription {
  readonly closed: boolean;
  close(): void;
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

  /**
   * Subscribe to environment-scoped refresh hints. The SDK invalidates its
   * cache before invoking onRefresh, and invokes it after reconnect because
   * the best-effort stream does not replay missed events.
   */
  subscribeToRefresh(
    onRefresh: () => void,
    options?: FeatureFlagsRefreshSubscriptionOptions,
  ): FeatureFlagsRefreshSubscription;
}

/** Signature of the createFeatureFlagsClient factory exported by the SDK. */
export type CreateFeatureFlagsClient = (
  options: FeatureFlagsClientOptions,
) => FeatureFlagsClient;
