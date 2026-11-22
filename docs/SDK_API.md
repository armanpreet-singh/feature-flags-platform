# TypeScript SDK public API contract (SDK-001)

**Status:** SDK-001 and SDK-002 are merged. SDK-003 implements runtime client initialization and credential validation; SDK-004 adds evaluation transport and response mapping.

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

The `@feature-flags/sdk` package entry exports the runtime `createFeatureFlagsClient` factory and the public types. A client is constructed synchronously; each network evaluation is asynchronous.

## Initialization and scope

- `apiUrl` must be an absolute HTTP(S) base URL, without the `/evaluation` path, credentials, query or fragment. Trailing path separators are normalized; an optional API path prefix is retained.
- `credential` must be the raw server-issued `ff_eval_` token: the prefix plus exactly 43 base64url characters. A pre-prefixed Bearer value or Better Auth management JWT is rejected.
- The options object is strict: it accepts only own data properties `apiUrl` and `credential`; extra fields (including tenant/environment selectors), inherited values and accessors are rejected.
- The normalized API base and credential are retained in private client instance fields. SDK-004 sends the credential as an HTTP Bearer token; it is not a request-body field or public property and is never serialized or logged.
- The credential determines the environment. One client instance is bound to that environment; use a separately issued credential and client for each environment.

## Evaluation semantics

`evaluateBoolean(flagKey, context, defaultValue)` accepts the same flag-key and user-context contract as `@feature-flags/contracts/evaluation`. The context requires a stable `userId` and may include up to 32 shallow scalar attributes; it is evaluation data, not authorization input.

The client sends an authenticated `POST` to `{apiUrl}/evaluation` with JSON body exactly `{ flagKey, context }`, `Accept: application/json`, `Content-Type: application/json` and `Authorization: Bearer <credential>`. The credential is never placed in JSON. The API returns the shared `EvaluationResponse` shape: `{ flagKey, value, reason }`. The SDK requires the response to contain exactly these three fields, the requested flag key, a Boolean value and one of the known reasons.

- For `CONFIGURED`, `ROLLOUT` or `TARGETING`, return the server's Boolean `value`.
- For `DEFAULT` (unknown/archived flag or missing configuration), return the caller-supplied `defaultValue`.
- Non-success HTTP responses reject with an error containing the HTTP status; response bodies are not read. Transport and JSON parsing failures also reject. None are silently converted to the supplied default. SDK-005 will specify the public error taxonomy, retry and cache behavior.

The current evaluator is Boolean-only. Multivariate values, streaming updates, browser-specific ergonomics and React bindings are outside this API slice.

## Chunk boundaries

- **SDK-001:** define and type-check the public interfaces only (this change).
- **SDK-002:** create the private `packages/sdk` workspace package, ESM entry and strict TypeScript build configuration (merged).
- **SDK-003:** implement `createFeatureFlagsClient`, strict URL/options validation, private credential retention and initialization tests (merged).
- **SDK-004:** implement the authenticated `POST /evaluation` request, validate the typed response and map `DEFAULT` to the caller default (current review branch).
- **SDK-005:** specify and test caching, transport, retry/error and lifecycle semantics.
- **SDK-006:** add user documentation and an executable integration example.

SDK-004 uses the Fetch API supplied by the runtime and adds no SDK runtime dependency. SDK-001 through SDK-004 require no database migration, Neon write or deployment. The package remains private until its private contracts declaration dependency can be bundled or published separately.
