/**
 * Public package entry point for @feature-flags/sdk.
 *
 * SDK-003 adds scoped client initialization, SDK-004 adds authenticated
 * Boolean evaluation, SDK-005 adds cache/retry/error/abort semantics, LIVE-004 adds environment-scoped refresh subscriptions, and
 * LIVE-005 verifies refresh catch-up and credential revocation end to end.
 */
export { createFeatureFlagsClient } from "./client.js";
export { FeatureFlagsError } from "./errors.js";
export type {
  FeatureFlagsErrorCode,
  FeatureFlagsErrorDetails,
} from "./errors.js";

export type {
  CreateFeatureFlagsClient,
  FeatureFlagsAbortSignal,
  FeatureFlagsClient,
  FeatureFlagsClientOptions,
  FeatureFlagsContext,
  FeatureFlagsEvaluationOptions,
  FeatureFlagsRefreshSubscription,
  FeatureFlagsRefreshSubscriptionOptions,
} from "@feature-flags/contracts/sdk";
