/**
 * Public package entry point for @feature-flags/sdk.
 *
 * SDK-003 adds synchronous client initialization and strict credential scope.
 * SDK-004 adds the evaluation transport and response mapping.
 */
export { createFeatureFlagsClient } from "./client.js";

export type {
  CreateFeatureFlagsClient,
  FeatureFlagsClient,
  FeatureFlagsClientOptions,
  FeatureFlagsContext,
} from "@feature-flags/contracts/sdk";
