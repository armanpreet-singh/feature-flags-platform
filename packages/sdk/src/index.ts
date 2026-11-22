/**
 * Public package entry point for @feature-flags/sdk.
 *
 * SDK-002 establishes the workspace package and emitted module/declaration
 * layout. Runtime initialization and evaluation are implemented in SDK-003
 * and SDK-004; keep this entry type-only until those chunks are complete.
 */
export type {
  CreateFeatureFlagsClient,
  FeatureFlagsClient,
  FeatureFlagsClientOptions,
  FeatureFlagsContext,
} from "@feature-flags/contracts/sdk";
