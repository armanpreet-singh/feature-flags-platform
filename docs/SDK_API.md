# TypeScript SDK public API contract (SDK-001)

**Status:** SDK-001 is accepted and merged. SDK-002 adds the private workspace package/build entry; runtime initialization and behavior remain deferred to SDK-003 through SDK-005.

## Public surface

The TypeScript SDK is a small environment-scoped client. The canonical type definitions live in the private workspace package at `@feature-flags/contracts/sdk`; the publishable `@feature-flags/sdk` package will re-export or bundle those declarations so consumers do not depend on the private contracts package.

```ts
export type FeatureFlagsContext = EvaluationUserContext;

export interface FeatureFlagsClientOptions {
  readonly apiUrl: string;
  readonly credential: string;
}

export interface FeatureFlagsClient {
  evaluateBoolean(
    flagKey: string,
    context: FeatureFlagsContext,
    defaultValue: boolean,
  ): Promise<boolean>;
}

export type CreateFeatureFlagsClient = (
  options: FeatureFlagsClientOptions,
) => FeatureFlagsClient;
```

The intended runtime factory is named `createFeatureFlagsClient`. The `@feature-flags/sdk` package entry now exposes these types; SDK-003 will add the runtime factory. A client is constructed synchronously; each network evaluation is asynchronous.

## Initialization and scope

- `apiUrl` is the absolute HTTP(S) API base URL, without the `/evaluation` path. The client sends requests to `POST /evaluation`.
- `credential` is the raw `ff_eval_` evaluation credential issued for one environment. It is not a Better Auth management JWT.
- The credential determines the environment. SDK options and evaluation context must not accept organization, project or environment IDs as selectors.
- The credential is sent as an HTTP Bearer token. The SDK never includes it in request bodies or logs.
- One client instance is bound to the environment represented by its credential; use a separately issued credential and client for each environment.

## Evaluation semantics

`evaluateBoolean(flagKey, context, defaultValue)` accepts the same flag-key and user-context contract as `@feature-flags/contracts/evaluation`. The context requires a stable `userId` and may include up to 32 shallow scalar attributes; it is evaluation data, not authorization input.

The client sends `{ flagKey, context }` to the existing environment-scoped evaluation endpoint. The API returns the shared `EvaluationResponse` shape: `{ flagKey, value, reason }`.

- For `CONFIGURED`, `ROLLOUT` or `TARGETING`, return the server's Boolean `value`.
- For `DEFAULT` (unknown/archived flag or missing configuration), return the caller-supplied `defaultValue`.
- Authentication, rate-limit, transport and server failures are not `DEFAULT` evaluations and must not be silently converted to the supplied default. SDK-005 defines the concrete error and cache behavior.

The current evaluator is Boolean-only. Multivariate values, streaming updates, browser-specific ergonomics and React bindings are outside this API slice.

## Chunk boundaries

- **SDK-001:** define and type-check the public interfaces only (this change).
- **SDK-002:** create the private `packages/sdk` workspace package, ESM entry and strict TypeScript build configuration (now in progress).
- **SDK-003:** implement `createFeatureFlagsClient`, validate options and handle the scoped credential.
- **SDK-004:** implement typed Boolean evaluation and the `DEFAULT` to caller-default mapping.
- **SDK-005:** specify and test caching, transport, retry/error and lifecycle semantics.
- **SDK-006:** add user documentation and an executable integration example.

SDK-001 introduced no runtime dependency or implementation. SDK-002 adds no additional runtime dependency, network behavior, database migration, Neon write or deployment. The package remains private until its private contracts declaration dependency can be bundled or published separately.
