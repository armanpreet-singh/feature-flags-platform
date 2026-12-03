# TypeScript SDK public API contract

**Status:** SDK-001 through SDK-006 and LIVE-004 are merged. LIVE-005 verifies refresh catch-up and credential revocation against the real API and documents terminal-auth cache invalidation.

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

export interface FeatureFlagsRefreshSubscriptionOptions {
  readonly signal?: FeatureFlagsAbortSignal;
  readonly onError?: (error: Error) => void;
}

export interface FeatureFlagsRefreshSubscription {
  readonly closed: boolean;
  close(): void;
}

export interface FeatureFlagsClient {
  evaluateBoolean(
    flagKey: string,
    context: FeatureFlagsContext,
    defaultValue: boolean,
    options?: FeatureFlagsEvaluationOptions,
  ): Promise<boolean>;

  subscribeToRefresh(
    onRefresh: () => void,
    options?: FeatureFlagsRefreshSubscriptionOptions,
  ): FeatureFlagsRefreshSubscription;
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

- apiUrl must be an absolute HTTPS base URL for remote hosts. Plain HTTP is accepted only for local loopback development hosts (localhost, 127.0.0.1, [::1]). The /evaluation path, credentials, query and fragment are rejected; trailing path separators are normalized and an optional API path prefix is retained.
- credential must be the raw server-issued ff_eval_ token: the prefix plus exactly 43 base64url characters. A pre-prefixed Bearer value or Better Auth management JWT is rejected.
- The options object accepts only own data properties apiUrl and credential; extra fields (including tenant/environment selectors), inherited values and accessors are rejected.
- The normalized API base and credential are retained in private instance fields. The credential is sent only as an HTTP Bearer token, never in the JSON request body, public properties or serialized client state.
- The credential determines the environment. One client instance is bound to that environment; use a separately issued credential and client for each environment.
- All SDK requests that carry the evaluation credential (evaluation POST and refresh SSE) set Fetch redirect to error. A redirected endpoint is treated as a transport failure; the bearer credential is not forwarded to a redirect target.
- The credential-issuance management response is marked Cache-Control: no-store because it contains the raw token. The token is returned once; only its SHA-256 digest is persisted and it is not copied into audit snapshots.
- Evaluation credentials have no automatic expiration or rotation in the current model. Rotate manually: issue a replacement for the same environment, deploy the new token to consumers, verify the consumers have moved, then revoke the old credential. Revocation rejects subsequent API evaluations; active SSE connections are closed at the server's next 30-second credential revalidation.
- The management API uses a separate Better Auth EdDSA JWT with a 15-minute lifetime. The API validates issuer, audience, signature, expiry and a 15-minute maximum token age. The web app obtains and sends this token only in server-side requests, using cache: no-store and rejecting redirects.
- API JWT verification is stateless with respect to Better Auth sessions: a JWT already issued can remain usable until its 15-minute expiry even after its browser session is revoked. Organization membership and permissions are still checked against canonical database membership on each management request.
- Without an active refresh subscription, an SDK's last successful cached evaluation can remain available for up to its 30-second cache TTL after credential revocation; a subsequent API request is rejected. Applications requiring faster propagation should keep the refresh subscription active and clear application-owned state on terminal auth failure.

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

## Refresh subscriptions and reconnect recovery

`subscribeToRefresh(onRefresh, options?)` opens an authenticated Fetch stream at `GET {apiUrl}/evaluation/events`. The SDK sends `Accept: text/event-stream` and the client's raw evaluation credential only in the `Authorization: Bearer` header. Fetch is used instead of native `EventSource` because the custom Authorization header is mandatory.

The subscription consumes SSE frames incrementally and accepts only the exact DEC-057 `evaluation.refresh` v1 event. Heartbeat comments, unknown events, malformed JSON and payloads containing extra fields are ignored. No event IDs, Last-Event-ID header or replay protocol is used.

The SDK invalidates its per-client cache and in-flight request map when the stream first connects, on every valid refresh event and after every successful reconnect. It then invokes `onRefresh`. The callback also fires on initial connection and reconnect to catch up with changes that occurred before the stream was established or while it was disconnected. Applications should re-evaluate their tracked flags in this callback by calling `evaluateBoolean`; the SDK deliberately does not maintain an application-owned flag registry.

An evaluation already in flight when invalidation happens may still resolve to its original caller, but newer evaluations do not coalesce with that old request and its response is not written back into the cache. This prevents a late response from overwriting the post-refresh state.

Connection EOF and transient network failures, HTTP 408, 429 and 5xx responses are retried with exponential backoff beginning at 250 ms and capped at 30 seconds. A valid `Retry-After` header is respected within that cap. HTTP 401/403 and other non-transient 4xx errors terminate the subscription and are reported through `onError`; revoked credentials are not retried indefinitely. A terminal 401/403 also invalidates the client's evaluation cache and in-flight coalescing map before the authentication error is reported. Pre-invalidation evaluations may finish for their original callers but cannot repopulate the new cache generation; subsequent evaluations therefore reach the API and surface the authorization failure rather than returning a cached Boolean.

The returned subscription handle exposes `closed` and `close()`. The optional `signal` aborts the subscription. Closing or aborting stops Fetch, cancels the response reader, clears pending reconnect timers and removes abort listeners. The optional `onError(error)` callback receives sanitized terminal errors. Exceptions thrown by `onRefresh` or `onError` handlers are isolated from the transport lifecycle.

Example:

```ts
const subscription = flags.subscribeToRefresh(() => {
  void flags.evaluateBoolean("checkout-v2", { userId: "user-123" }, false)
    .then((enabled) => renderCheckout(enabled))
    .catch(reportEvaluationError);
}, {
  onError: reportSubscriptionError,
});

// On application teardown:
subscription.close();
```

For server-side consumers, keep the client and environment credential in the trusted runtime. Each environment needs its own credential-scoped client and subscription.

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


## Getting started — Node.js example

The SDK package is currently private and is not published to the npm registry. The example below runs inside this repository after building the workspace package. Use Node.js 26.13.1 or later in the supported Node 26 range and pnpm 12.21.0.

### 1. Issue an environment evaluation credential

An authenticated management user with the `environment:update` permission can issue a credential for an active environment:

```sh
curl --fail-with-body --silent --show-error \
  --request POST \
  "$FEATURE_FLAGS_API_URL/organizations/$ORGANIZATION_ID/projects/$PROJECT_ID/environments/$ENVIRONMENT_ID/evaluation-credentials" \
  --header "Authorization: Bearer $MANAGEMENT_API_TOKEN" \
  --header "Content-Type: application/json" \
  --data '{"name":"node-sdk-example"}'
```

The response includes a one-time raw `token` in the `ff_eval_[A-Za-z0-9_-]{43}` format. Store it directly in a secret manager or a protected runtime environment variable. The API stores only its hash; the token cannot be retrieved again after issuance. Do not commit it, put it in client-side code, or use the management API token as the SDK credential.

To revoke it, call `DELETE` on the same route with `/{credentialId}` appended, using an authenticated management bearer token. Revocation is scoped to the same organization, project and environment.

### 2. Configure the example

Set the following variables in the shell or deployment secret manager. Use the API base URL, not the `/evaluation` endpoint. The user ID should be stable for the same end user across evaluations.

```sh
export FEATURE_FLAGS_API_URL="https://your-api.example.com"
export FEATURE_FLAGS_EVALUATION_CREDENTIAL="ff_eval_<issued-token>"
export FEATURE_FLAGS_FLAG_KEY="checkout-v2"
export FEATURE_FLAGS_USER_ID="user-123"
export FEATURE_FLAGS_DEFAULT="false"
# Optional per-attempt timeout (1–120000 ms; defaults to 5000).
export FEATURE_FLAGS_TIMEOUT_MS="5000"
```

`FEATURE_FLAGS_DEFAULT` accepts only `true` or `false`; it defaults to `false` when omitted. The credential must remain server-side and must not be exposed to browsers.

### 3. Build and run

From the repository root:

```sh
pnpm --filter @feature-flags/sdk build
pnpm --filter @feature-flags/sdk example
```

The executable example is `packages/sdk/examples/node-client.mjs`. It constructs an environment-scoped client and evaluates the supplied flag for the supplied user. It prints the flag key and Boolean result, but never prints the credential or request headers. Typed SDK failures are reported using their stable error code and safe HTTP metadata.

The example requires access to a running API and a valid, non-revoked evaluation credential for the selected environment. CI exercises the same example with a deterministic Fetch stub; it does not require production credentials or a live API.

### 4. Use the SDK in application code

The minimal application call is:

```ts
import { createFeatureFlagsClient } from "@feature-flags/sdk";

const flags = createFeatureFlagsClient({
  apiUrl: process.env.FEATURE_FLAGS_API_URL!,
  credential: process.env.FEATURE_FLAGS_EVALUATION_CREDENTIAL!,
});

const enabled = await flags.evaluateBoolean(
  "checkout-v2",
  { userId: "user-123" },
  false,
);
```

Keep the factory on the server side where the evaluation credential can be protected. Instantiate separate clients with separate issued credentials for different environments. The request body contains only the flag key and user context; the SDK attaches the environment credential as a Bearer token.

For detailed cache, timeout, cancellation, retry and error behavior, see the sections above. The repository executable uses an optional per-call timeout; the API contract also supports a native AbortSignal through the fourth `evaluateBoolean` argument.

## Chunk boundaries

- SDK-001: define the public TypeScript API.
- SDK-002: create the private SDK workspace package and strict TypeScript build.
- SDK-003: implement synchronous client initialization, strict URL/options validation and private credential retention.
- SDK-004: implement authenticated Boolean evaluation, exact response validation and caller-default mapping.
- SDK-005: implement bounded per-client caching, in-flight coalescing, retry/timeout/abort policy, typed errors and lifecycle tests.
- SDK-006: provide this server-side quickstart, environment-scoped credential issuance/revocation instructions and an executable/tested Node.js integration example.
- LIVE-004: add an authenticated Fetch-based SSE subscription, strict refresh-event parsing, SDK cache/in-flight invalidation, reconnect catch-up with bounded backoff, and explicit close/AbortSignal lifecycle.

SDK-005, SDK-006 and LIVE-004 add no runtime dependency, database migration, Neon/production write or Render deployment. The package remains private until its private contracts declaration dependency can be bundled or separately published.

## React integration (ADV-005)

The private @feature-flags/react package provides FeatureFlagsProvider, useFeatureFlag and useFeatureFlags. It is designed for client-rendered React UI while keeping the raw environment evaluation credential in a trusted server runtime.

**Security boundary:** do not create @feature-flags/sdk clients in browser code, pass them through React props, or embed ff_eval_ credentials in a client bundle. The React provider accepts an application-owned evaluator function—typically a Next.js Server Action or a same-origin authenticated proxy. The server action creates/uses the core SDK client in the server runtime, authenticates the user, derives the authoritative userId from the session, validates any allowed targeting attributes and returns only the Boolean result.

### Next.js Server Action adapter

Server-only action module (the example application supplies requireAuthenticatedUser and its attribute allowlist):

```ts
"use server";

import { createFeatureFlagsClient } from "@feature-flags/sdk";
import type { FeatureFlagEvaluationRequest } from "@feature-flags/react";

const apiUrl = process.env.FEATURE_FLAGS_API_URL;
const credential = process.env.FEATURE_FLAGS_EVALUATION_CREDENTIAL;
if (!apiUrl || !credential) {
  throw new Error("Feature flag evaluation server configuration is missing.");
}
const flags = createFeatureFlagsClient({ apiUrl, credential });
const EVALUABLE_FLAG_KEYS = new Set(["checkout-v2"]);

export async function evaluateFeatureFlag(input: FeatureFlagEvaluationRequest): Promise<boolean> {
  const user = await requireAuthenticatedUser();
  if (!EVALUABLE_FLAG_KEYS.has(input.flagKey)) {
    throw new Error("This flag is not available to the current application.");
  }
  const context = {
    // The browser request type has no userId field; bind identity to the verified session.
    userId: user.id,
    // Validate and allow-list attributes before forwarding them.
    ...(input.context.attributes ? { attributes: validateFlagAttributes(input.context.attributes) } : {}),
  };
  return flags.evaluateBoolean(input.flagKey, context, input.defaultValue);
}
```

Client provider wrapper:

```tsx
"use client";

import type { ReactNode } from "react";
import { FeatureFlagsProvider } from "@feature-flags/react";
import { evaluateFeatureFlag } from "./actions";

export function AppFeatureFlagsProvider({ children }: { children: ReactNode }) {
  return <FeatureFlagsProvider evaluate={evaluateFeatureFlag}>{children}</FeatureFlagsProvider>;
}
```

A client component can then consume the flag:

```tsx
"use client";

import { useFeatureFlag } from "@feature-flags/react";

export function CheckoutButton({ plan }: { plan: "free" | "pro" }) {
  const { value, isLoading, error, refresh } = useFeatureFlag(
    "checkout-v2",
    { attributes: { plan } },
    false,
  );

  if (isLoading) return <button disabled>Loading checkout…</button>;
  if (error) return <button onClick={refresh}>Retry checkout availability</button>;
  return value ? <button>New checkout</button> : <button>Classic checkout</button>;
}
```

The browser request type exposes targeting attributes only; it cannot express a `userId`. The server action authenticates every invocation, binds identity exclusively to the verified session, allow-lists evaluable flag keys and validates/allow-lists every targeting attribute. Evaluation credentials remain server-side; only the Boolean result crosses the server-action boundary. The example fails fast when either server environment variable is missing.

useFeatureFlag renders defaultValue during server rendering and starts evaluation after hydration. Its returned refresh() re-evaluates only that flag; useFeatureFlags().refresh() and the provider refresh subscription re-evaluate every mounted flag. Refresh notifications received within one microtask are coalesced. A refresh retains the last known Boolean while loading and after a failed refresh; the caller default is used until the first successful result. Late results from obsolete requests or unmounted hooks are ignored. Evaluation failures are exposed as error; they are never silently represented as a successful result.

The provider optionally accepts an application-owned, browser-safe subscribeToRefresh(onRefresh) adapter. Its subscription is closed when the provider unmounts or the adapter changes; cleanup failures are reported through onRefreshError. Wrap evaluate and subscribeToRefresh in useCallback/useMemo so parent renders do not replace adapters unnecessarily. evaluate is held behind a stable provider callback; changing subscribeToRefresh intentionally replaces its subscription. Use per-flag refresh() or provider-wide useFeatureFlags().refresh() after application-known updates. The raw SDK SSE subscription uses the evaluation credential and must not be connected directly from browser code.

The React package is a peer integration for React 18/19; it does not bundle React or add a runtime dependency. It remains a private workspace package alongside @feature-flags/sdk.