# TypeScript SDK public API contract

**Status:** SDK-001 through SDK-004 are merged. SDK-005 implements cache, retry, timeout/abort, typed failure and request-lifecycle semantics.

## Public surface

The canonical type definitions live in the private workspace package at @feature-flags/contracts/sdk. The @feature-flags/sdk package re-exports those types. The package remains private until its emitted declarations can be bundled or the contracts package can be published.

```ts
export type FeatureFlagsContext = EvaluationUserContext;

export interface FeatureFlagsAbortSignal {
  readonly aborted: boolean;
}

export interface FeatureFlagsEvaluationOptions {
  readonly signal?: FeatureFlagsAbortSignal;
  readonly timeoutMs?: number;
}

export interface FeatureFlagsClientOptions {
  readonly apiUrl: string;
  readonly credential: string;
}

export interface FeatureFlagsClient {
  evaluateBoolean(
    flagKey: string,
    context: FeatureFlagsContext,
    defaultValue: boolean,
    options?: FeatureFlagsEvaluationOptions,
  ): Promise<boolean>;
}

export type FeatureFlagsErrorCode =
  | "ABORTED"
  | "AUTHENTICATION"
  | "HTTP"
  | "INVALID_REQUEST"
  | "INVALID_RESPONSE"
  | "NETWORK"
  | "RATE_LIMITED"
  | "SERVER"
  | "TIMEOUT"
  | "UNSUPPORTED_RUNTIME";

export class FeatureFlagsError extends Error {
  readonly code: FeatureFlagsErrorCode;
  readonly status: number | undefined;
  readonly retryAfterMs: number | undefined;
}
```

A client is constructed synchronously. Each evaluation is asynchronous. The optional fourth argument controls one evaluation; a native runtime AbortSignal is accepted structurally without adding DOM or Node type dependencies to the contracts package.

## Initialization and scope

- apiUrl must be an absolute HTTP(S) base URL, without the /evaluation path, credentials, query or fragment. Trailing path separators are normalized; an optional API path prefix is retained.
- credential must be the raw server-issued ff_eval_ token: the prefix plus exactly 43 base64url characters. A pre-prefixed Bearer value or Better Auth management JWT is rejected.
- The options object accepts only own data properties apiUrl and credential; extra fields (including tenant/environment selectors), inherited values and accessors are rejected.
- The normalized API base and credential are retained in private instance fields. The credential is sent only as an HTTP Bearer token, never in the JSON request body, public properties or serialized client state.
- The credential determines the environment. One client instance is bound to that environment; use a separately issued credential and client for each environment.

## Evaluation and cache semantics

evaluateBoolean(flagKey, context, defaultValue, options?) accepts the shared evaluation flag-key and user-context contract. The client sends an authenticated POST to {apiUrl}/evaluation with JSON body exactly { flagKey, context } and JSON accept/content headers.

The successful API response must contain exactly flagKey, Boolean value and known reason, with the requested flag key.

- For CONFIGURED, ROLLOUT or TARGETING, return the server's Boolean value.
- For DEFAULT, return the caller's defaultValue.
- Each client maintains a private in-memory LRU cache with a 30-second TTL and a maximum of 1,000 entries. TTL expiry is lazy (checked on read); there are no background refresh timers.
- Cache entries store the validated API response, not the final Boolean. Therefore two callers with different defaults receive their own default for the same cached DEFAULT response.
- All valid successful responses, including DEFAULT, are cached. Failed, aborted, timed-out or malformed evaluations are never cached.
- Concurrent identical serialized requests on the same client share one in-flight request when the default timeout is used and no caller AbortSignal is supplied. Calls with a signal or a custom timeout use independent requests so one caller cannot cancel another caller's work.
- Cache and in-flight state are isolated per client/environment. They are released when the client becomes unreachable; there is no explicit close/dispose method and no background worker.

## Timeout, abort and retry policy

The optional options argument supports:

- timeoutMs: per-attempt timeout in milliseconds, integer range 1–120,000; defaults to 5,000. A retry receives a fresh per-attempt timeout.
- signal: a native AbortSignal to cancel this caller's request. Pre-aborted calls reject before cache lookup; aborts are not retried. When a signal is supplied, the call does not join a shared in-flight request.

The SDK makes at most two retries after the first attempt:

- Retry transient network failures and per-attempt timeouts with 100 ms then 200 ms backoff.
- Retry HTTP 408 and 5xx responses with the same bounded backoff unless a valid Retry-After header is present, in which case it is respected.
- Retry HTTP 429 only when a valid Retry-After header is present. A server-requested delay greater than 30 seconds is not retried automatically.
- Do not retry authentication failures (401/403), other 4xx responses, invalid JSON or malformed/mismatched response payloads.
- HTTP error response bodies are never read. Retry policy does not convert failures into the caller default.

## Typed errors

Runtime failures reject with the exported FeatureFlagsError class. Inspect error.code rather than parsing messages.

| Code | Meaning |
|---|---|
| ABORTED | Caller AbortSignal cancelled the request |
| AUTHENTICATION | HTTP 401 or 403 |
| HTTP | Other non-success HTTP status |
| INVALID_REQUEST | Request body could not be serialized |
| INVALID_RESPONSE | Invalid JSON or invalid/mismatched evaluation response |
| NETWORK | Network failure after retries |
| RATE_LIMITED | HTTP 429 after the permitted retry policy |
| SERVER | HTTP 5xx after the permitted retry policy |
| TIMEOUT | Per-attempt timeout after the permitted retry policy |
| UNSUPPORTED_RUNTIME | Required Fetch, AbortController or timer API is unavailable |

The error exposes status for HTTP failures and parsed retryAfterMs when supplied by the server. Messages are sanitized: the SDK does not attach credentials, response bodies or raw transport error messages. None of these failures is silently converted into defaultValue.

## Chunk boundaries

- SDK-001: define the public TypeScript API.
- SDK-002: create the private SDK workspace package and strict TypeScript build.
- SDK-003: implement synchronous client initialization, strict URL/options validation and private credential retention.
- SDK-004: implement authenticated Boolean evaluation, exact response validation and caller-default mapping.
- SDK-005: implement bounded per-client caching, in-flight coalescing, retry/timeout/abort policy, typed errors and lifecycle tests.
- SDK-006: add end-user usage documentation and an executable integration example.

SDK-005 adds no runtime dependency, database migration, Neon/production write or Render deployment. The package remains private until its private contracts declaration dependency can be bundled or separately published.
