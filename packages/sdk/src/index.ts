/**
 * Public package entry point for @feature-flags/sdk.
 *
 * SDK-003 adds scoped client initialization, SDK-004 adds authenticated
 * Boolean evaluation, and SDK-005 adds cache/retry/error/abort semantics.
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
} from "@feature-flags/contracts/sdk";
