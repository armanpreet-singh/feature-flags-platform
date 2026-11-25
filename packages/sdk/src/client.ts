import type {
  CreateFeatureFlagsClient,
  FeatureFlagsAbortSignal,
  FeatureFlagsClient,
  FeatureFlagsClientOptions,
  FeatureFlagsContext,
  FeatureFlagsEvaluationOptions,
  FeatureFlagsRefreshSubscription,
  FeatureFlagsRefreshSubscriptionOptions,
} from "@feature-flags/contracts/sdk";
import type { EvaluationResponse } from "@feature-flags/contracts/evaluation";

import { FeatureFlagsError } from "./errors.js";
import { createRefreshSubscription } from "./refresh-subscription.js";

const EVALUATION_CREDENTIAL_PATTERN = /^ff_eval_[A-Za-z0-9_-]{43}$/u;
const CLIENT_OPTION_KEYS = ["apiUrl", "credential"] as const;
const REQUEST_OPTION_KEYS = ["signal", "timeoutMs"] as const;
const EVALUATION_REASONS: ReadonlySet<EvaluationResponse["reason"]> = new Set([
  "CONFIGURED",
  "DEFAULT",
  "ROLLOUT",
  "TARGETING",
]);

const CACHE_TTL_MS = 30_000;
const CACHE_MAX_ENTRIES = 1_000;
const DEFAULT_TIMEOUT_MS = 5_000;
const MAX_TIMEOUT_MS = 120_000;
const MAX_RETRIES = 2;
const MAX_RETRY_AFTER_MS = 30_000;
const RETRY_BACKOFF_MS = [100, 200] as const;

interface ValidatedClientOptions {
  readonly apiUrl: string;
  readonly credential: string;
}

interface ValidatedEvaluationOptions {
  readonly signal: FeatureFlagsAbortSignal | undefined;
  readonly timeoutMs: number;
}

interface ParsedApiUrl {
  readonly protocol: string;
  readonly hostname: string;
  readonly username: string;
  readonly password: string;
  readonly pathname: string;
  readonly origin: string;
}

interface EvaluationFetchResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly headers?: {
    get(name: string): string | null;
  };
  json(): Promise<unknown>;
}

interface EvaluationAbortSignal {
  readonly aborted: boolean;
  addEventListener(
    type: "abort",
    listener: () => void,
    options?: { readonly once?: boolean },
  ): void;
  removeEventListener(type: "abort", listener: () => void): void;
}

interface EvaluationAbortController {
  readonly signal: EvaluationAbortSignal;
  abort(): void;
}

interface EvaluationFetchInit {
  readonly method: "POST";
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
  readonly redirect: "error";
  readonly signal: EvaluationAbortSignal;
}

type EvaluationFetch = (
  input: string,
  init: EvaluationFetchInit,
) => Promise<EvaluationFetchResponse>;

interface RuntimeGlobals {
  readonly URL: new (value: string) => ParsedApiUrl;
  readonly fetch?: EvaluationFetch;
  readonly AbortController?: new () => EvaluationAbortController;
  setTimeout(callback: () => void, delay: number): unknown;
  clearTimeout(handle: unknown): void;
}

interface CacheEntry {
  readonly expiresAt: number;
  readonly response: EvaluationResponse;
}

interface EvaluationAttemptResult {
  readonly response: EvaluationFetchResponse;
  readonly payload?: unknown;
}

const runtime = globalThis as unknown as RuntimeGlobals;

function invalidOptions(): never {
  throw new TypeError(
    "Client options must be a plain object containing only apiUrl and credential.",
  );
}

function readOption(options: object, key: (typeof CLIENT_OPTION_KEYS)[number]): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(options, key);
  if (!descriptor || !("value" in descriptor)) {
    return invalidOptions();
  }
  return descriptor.value;
}

function readRequestOption(
  options: object,
  key: (typeof REQUEST_OPTION_KEYS)[number],
): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(options, key);
  if (!descriptor || !("value" in descriptor)) {
    throw new TypeError("Evaluation options must contain only own data properties.");
  }
  return descriptor.value;
}

export function normalizeApiUrl(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.trim() !== value) {
    throw new TypeError("apiUrl must be an absolute HTTPS API base URL or local HTTP loopback URL.");
  }

  let parsed: ParsedApiUrl;
  try {
    parsed = new runtime.URL(value);
  } catch {
    throw new TypeError("apiUrl must be an absolute HTTPS API base URL or local HTTP loopback URL.");
  }

  const isLoopbackHostname =
    parsed.hostname === "localhost" ||
    parsed.hostname.endsWith(".localhost") ||
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "[::1]";
  if (
    (parsed.protocol !== "https:" &&
      !(parsed.protocol === "http:" && isLoopbackHostname)) ||
    parsed.hostname.length === 0 ||
    parsed.username.length > 0 ||
    parsed.password.length > 0 ||
    value.includes("?") ||
    value.includes("#")
  ) {
    throw new TypeError(
      "apiUrl must use HTTPS for remote hosts (HTTP is allowed only for localhost/loopback development) and cannot contain credentials, a query or a fragment.",
    );
  }

  const path = parsed.pathname.replace(/\/+$/u, "");
  if (path === "/evaluation" || path.endsWith("/evaluation")) {
    throw new TypeError("apiUrl must be the API base URL without the /evaluation path.");
  }

  return `${parsed.origin}${path}`;
}

function validateOptions(options: unknown): ValidatedClientOptions {
  if (
    typeof options !== "object" ||
    options === null ||
    Array.isArray(options)
  ) {
    return invalidOptions();
  }

  const prototype = Object.getPrototypeOf(options);
  if (prototype !== Object.prototype && prototype !== null) {
    return invalidOptions();
  }

  const keys = Reflect.ownKeys(options);
  if (
    keys.length !== CLIENT_OPTION_KEYS.length ||
    !keys.includes("apiUrl") ||
    !keys.includes("credential")
  ) {
    return invalidOptions();
  }

  const apiUrl = normalizeApiUrl(readOption(options, "apiUrl"));
  const credential = readOption(options, "credential");
  if (
    typeof credential !== "string" ||
    !EVALUATION_CREDENTIAL_PATTERN.test(credential)
  ) {
    throw new TypeError(
      "credential must be a raw environment-scoped ff_eval_ evaluation credential.",
    );
  }

  return Object.freeze({ apiUrl, credential });
}

function validateEvaluationOptions(
  input: FeatureFlagsEvaluationOptions | undefined,
): ValidatedEvaluationOptions {
  if (input === undefined) {
    return { signal: undefined, timeoutMs: DEFAULT_TIMEOUT_MS };
  }
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input)
  ) {
    throw new TypeError("Evaluation options must be a plain object.");
  }

  const prototype = Object.getPrototypeOf(input);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError("Evaluation options must be a plain object.");
  }

  const keys = Reflect.ownKeys(input);
  if (
    keys.some((key) =>
      typeof key !== "string" ||
      !REQUEST_OPTION_KEYS.includes(key as (typeof REQUEST_OPTION_KEYS)[number]),
    )
  ) {
    throw new TypeError("Evaluation options contain an unsupported property.");
  }

  const values: { signal?: unknown; timeoutMs?: unknown } = {};
  for (const key of keys) {
    if (key === "signal" || key === "timeoutMs") {
      values[key] = readRequestOption(
        input,
        key as (typeof REQUEST_OPTION_KEYS)[number],
      );
    }
  }

  let signal: FeatureFlagsAbortSignal | undefined;
  if (values.signal !== undefined) {
    if (
      typeof values.signal !== "object" ||
      values.signal === null ||
      typeof (values.signal as FeatureFlagsAbortSignal).aborted !== "boolean"
    ) {
      throw new TypeError("signal must be an AbortSignal.");
    }
    signal = values.signal as FeatureFlagsAbortSignal;
  }

  const timeoutMs =
    values.timeoutMs === undefined ? DEFAULT_TIMEOUT_MS : values.timeoutMs;
  if (
    typeof timeoutMs !== "number" ||
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > MAX_TIMEOUT_MS
  ) {
    throw new TypeError(`timeoutMs must be an integer from 1 to ${MAX_TIMEOUT_MS}.`);
  }

  return { signal, timeoutMs };
}

function parseEvaluationResponse(
  value: unknown,
  expectedFlagKey: string,
): EvaluationResponse | null {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return null;
  }

  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    return null;
  }

  const keys = Object.keys(value);
  if (
    keys.length !== 3 ||
    !keys.includes("flagKey") ||
    !keys.includes("value") ||
    !keys.includes("reason")
  ) {
    return null;
  }

  const response = value as Record<string, unknown>;
  if (
    response.flagKey !== expectedFlagKey ||
    typeof response.value !== "boolean" ||
    typeof response.reason !== "string" ||
    !EVALUATION_REASONS.has(response.reason as EvaluationResponse["reason"])
  ) {
    return null;
  }

  return Object.freeze({
    flagKey: response.flagKey,
    value: response.value,
    reason: response.reason as EvaluationResponse["reason"],
  });
}

function getExternalAbortMethods(signal: FeatureFlagsAbortSignal | undefined): {
  addEventListener?: (
    type: "abort",
    listener: () => void,
    options?: { readonly once?: boolean },
  ) => void;
  removeEventListener?: (type: "abort", listener: () => void) => void;
} | undefined {
  if (!signal) return undefined;
  return signal as FeatureFlagsAbortSignal & {
    addEventListener?: (
      type: "abort",
      listener: () => void,
      options?: { readonly once?: boolean },
    ) => void;
    removeEventListener?: (type: "abort", listener: () => void) => void;
  };
}

function listenForAbort(
  signal: FeatureFlagsAbortSignal | undefined,
  listener: () => void,
): () => void {
  const methods = getExternalAbortMethods(signal);
  if (!methods || typeof methods.addEventListener !== "function") {
    return () => {};
  }

  methods.addEventListener("abort", listener, { once: true });
  return () => methods.removeEventListener?.("abort", listener);
}

function abortedError(): FeatureFlagsError {
  return new FeatureFlagsError("ABORTED", "Evaluation request was aborted.");
}

function timeoutError(): FeatureFlagsError {
  return new FeatureFlagsError("TIMEOUT", "Evaluation request timed out.");
}

function retryDelayFromHeader(response: EvaluationFetchResponse): number | undefined {
  try {
    const value = response.headers?.get("retry-after");
    if (value === null || value === undefined || value.trim().length === 0) {
      return undefined;
    }

    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.ceil(seconds * 1_000);
    }

    const date = Date.parse(value);
    return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined;
  } catch {
    return undefined;
  }
}

function httpError(
  status: number,
  retryAfterMs: number | undefined,
): FeatureFlagsError {
  const details = {
    status,
    ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
  };

  if (status === 401 || status === 403) {
    return new FeatureFlagsError(
      "AUTHENTICATION",
      `Evaluation request was rejected with HTTP ${status}.`,
      details,
    );
  }
  if (status === 429) {
    return new FeatureFlagsError(
      "RATE_LIMITED",
      "Evaluation request exceeded the API rate limit.",
      details,
    );
  }
  if (status >= 500) {
    return new FeatureFlagsError(
      "SERVER",
      `Evaluation service failed with HTTP ${status}.`,
      details,
    );
  }
  return new FeatureFlagsError(
    "HTTP",
    `Evaluation request failed with HTTP ${status}.`,
    details,
  );
}

function waitForRetry(
  delayMs: number,
  signal: FeatureFlagsAbortSignal | undefined,
): Promise<void> {
  if (signal?.aborted) return Promise.reject(abortedError());

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer: unknown;
    let removeAbortListener = () => {};
    const finish = (error?: FeatureFlagsError) => {
      if (settled) return;
      settled = true;
      runtime.clearTimeout(timer);
      removeAbortListener();
      if (error) reject(error);
      else resolve();
    };

    timer = runtime.setTimeout(() => finish(), delayMs);
    removeAbortListener = listenForAbort(signal, () => {
      if (signal?.aborted) finish(abortedError());
    });

    if (signal?.aborted) finish(abortedError());
  });
}

function validateTimeoutRuntime(): void {
  if (
    typeof runtime.AbortController !== "function" ||
    typeof runtime.setTimeout !== "function" ||
    typeof runtime.clearTimeout !== "function"
  ) {
    throw new FeatureFlagsError(
      "UNSUPPORTED_RUNTIME",
      "This runtime does not provide the required Fetch abort and timer APIs.",
    );
  }
}

/**
 * Holds the normalized API base and raw evaluation credential in private
 * instance fields. Cache and in-flight state are also private to this client.
 */
class EnvironmentScopedFeatureFlagsClient implements FeatureFlagsClient {
  readonly #apiUrl: string;
  readonly #credential: string;
  readonly #cache = new Map<string, CacheEntry>();
  readonly #inFlight = new Map<string, Promise<EvaluationResponse>>();
  #cacheRevision = 0;

  constructor(options: ValidatedClientOptions) {
    this.#apiUrl = options.apiUrl;
    this.#credential = options.credential;
    Object.freeze(this);
  }

  async evaluateBoolean(
    flagKey: string,
    context: FeatureFlagsContext,
    defaultValue: boolean,
    options?: FeatureFlagsEvaluationOptions,
  ): Promise<boolean> {
    if (typeof defaultValue !== "boolean") {
      throw new TypeError("defaultValue must be a Boolean.");
    }

    const requestOptions = validateEvaluationOptions(options);
    if (requestOptions.signal?.aborted) {
      throw abortedError();
    }

    let body: string;
    try {
      const serialized = JSON.stringify({ flagKey, context });
      if (typeof serialized !== "string") throw new TypeError("Request is not serializable.");
      body = serialized;
    } catch {
      throw new FeatureFlagsError(
        "INVALID_REQUEST",
        "Evaluation request could not be serialized.",
      );
    }

    const cached = this.#getCached(body);
    if (cached) {
      return cached.reason === "DEFAULT" ? defaultValue : cached.value;
    }

    const shareInFlight =
      requestOptions.signal === undefined &&
      requestOptions.timeoutMs === DEFAULT_TIMEOUT_MS;
    let request: Promise<EvaluationResponse>;

    const existing = shareInFlight ? this.#inFlight.get(body) : undefined;
    if (existing) {
      request = existing;
    } else {
      request = this.#fetchAndCache(
        body,
        flagKey,
        requestOptions.signal,
        requestOptions.timeoutMs,
      );
      if (shareInFlight) {
        this.#inFlight.set(body, request);
        void request.then(
          () => {
            if (this.#inFlight.get(body) === request) this.#inFlight.delete(body);
          },
          () => {
            if (this.#inFlight.get(body) === request) this.#inFlight.delete(body);
          },
        );
      }
    }

    const evaluation = await request;
    return evaluation.reason === "DEFAULT" ? defaultValue : evaluation.value;
  }

  subscribeToRefresh(
    onRefresh: () => void,
    options?: FeatureFlagsRefreshSubscriptionOptions,
  ): FeatureFlagsRefreshSubscription {
    return createRefreshSubscription(
      this.#apiUrl,
      this.#credential,
      onRefresh,
      options,
      () => this.#invalidateCache(),
    );
  }

  #invalidateCache(): void {
    this.#cacheRevision += 1;
    this.#cache.clear();
    // Calls started before the invalidation must not be shared with re-evaluations.
    this.#inFlight.clear();
  }

  #getCached(key: string): EvaluationResponse | undefined {
    const entry = this.#cache.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.#cache.delete(key);
      return undefined;
    }

    this.#cache.delete(key);
    this.#cache.set(key, entry);
    return entry.response;
  }

  #storeCache(key: string, response: EvaluationResponse): void {
    this.#cache.delete(key);
    this.#cache.set(key, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      response,
    });

    while (this.#cache.size > CACHE_MAX_ENTRIES) {
      const oldest = this.#cache.keys().next().value;
      if (oldest === undefined) break;
      this.#cache.delete(oldest);
    }
  }

  async #fetchAndCache(
    body: string,
    flagKey: string,
    signal: FeatureFlagsAbortSignal | undefined,
    timeoutMs: number,
  ): Promise<EvaluationResponse> {
    const cacheRevision = this.#cacheRevision;
    const evaluation = await this.#fetchWithRetry(body, flagKey, signal, timeoutMs);
    // A refresh event/reconnect racing this request must not repopulate stale cache.
    if (cacheRevision === this.#cacheRevision) {
      this.#storeCache(body, evaluation);
    }
    return evaluation;
  }

  async #fetchWithRetry(
    body: string,
    flagKey: string,
    signal: FeatureFlagsAbortSignal | undefined,
    timeoutMs: number,
  ): Promise<EvaluationResponse> {
    const fetchFunction = runtime.fetch;
    if (typeof fetchFunction !== "function") {
      throw new FeatureFlagsError(
        "UNSUPPORTED_RUNTIME",
        "A Fetch API implementation is required to evaluate flags.",
      );
    }
    validateTimeoutRuntime();

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      if (signal?.aborted) throw abortedError();

      try {
        const attemptResult = await this.#sendRequest(
          fetchFunction,
          body,
          signal,
          timeoutMs,
        );
        const { response, payload } = attemptResult;

        if (!response.ok) {
          const retryAfterMs = retryDelayFromHeader(response);
          const retryableStatus =
            response.status === 408 ||
            response.status === 429 ||
            response.status >= 500;
          const retryAfterWithinBound =
            retryAfterMs === undefined || retryAfterMs <= MAX_RETRY_AFTER_MS;
          const canRetry =
            attempt < MAX_RETRIES &&
            retryableStatus &&
            retryAfterWithinBound &&
            (response.status !== 429 || retryAfterMs !== undefined);

          if (canRetry) {
            await waitForRetry(
              retryAfterMs ?? RETRY_BACKOFF_MS[attempt] ?? 200,
              signal,
            );
            continue;
          }

          throw httpError(response.status, retryAfterMs);
        }

        let evaluation: EvaluationResponse | null;
        try {
          evaluation = parseEvaluationResponse(payload, flagKey);
        } catch {
          evaluation = null;
        }
        if (!evaluation) {
          throw new FeatureFlagsError(
            "INVALID_RESPONSE",
            "Evaluation API returned an invalid response.",
          );
        }

        return evaluation;
      } catch (error) {
        if (error instanceof FeatureFlagsError) {
          if (
            (error.code === "NETWORK" || error.code === "TIMEOUT") &&
            attempt < MAX_RETRIES
          ) {
            await waitForRetry(RETRY_BACKOFF_MS[attempt] ?? 200, signal);
            continue;
          }
          throw error;
        }

        if (signal?.aborted) throw abortedError();
        if (attempt < MAX_RETRIES) {
          await waitForRetry(RETRY_BACKOFF_MS[attempt] ?? 200, signal);
          continue;
        }
        throw new FeatureFlagsError(
          "NETWORK",
          "Evaluation request failed due to a network error.",
        );
      }
    }

    throw new FeatureFlagsError(
      "NETWORK",
      "Evaluation request failed after the retry limit.",
    );
  }

  async #sendRequest(
    fetchFunction: EvaluationFetch,
    body: string,
    externalSignal: FeatureFlagsAbortSignal | undefined,
    timeoutMs: number,
  ): Promise<EvaluationAttemptResult> {
    const Controller = runtime.AbortController;
    if (typeof Controller !== "function") {
      throw new FeatureFlagsError(
        "UNSUPPORTED_RUNTIME",
        "This runtime does not provide AbortController.",
      );
    }
    if (externalSignal?.aborted) throw abortedError();

    const controller = new Controller();
    let timedOut = false;
    let externallyAborted = false;

    const onExternalAbort = () => {
      if (externalSignal?.aborted) {
        externallyAborted = true;
        controller.abort();
      }
    };
    const removeAbortListener = listenForAbort(externalSignal, onExternalAbort);
    const timeout = runtime.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetchFunction.call(
        globalThis,
        `${this.#apiUrl}/evaluation`,
        {
          method: "POST",
          headers: {
            accept: "application/json",
            authorization: `Bearer ${this.#credential}`,
            "content-type": "application/json",
          },
          body,
          redirect: "error",
          signal: controller.signal,
        },
      );

      if (externallyAborted || externalSignal?.aborted) throw abortedError();
      if (timedOut) throw timeoutError();

      if (!response.ok) return { response };

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        if (externallyAborted || externalSignal?.aborted) throw abortedError();
        if (timedOut) throw timeoutError();
        throw new FeatureFlagsError(
          "INVALID_RESPONSE",
          "Evaluation API returned invalid JSON.",
        );
      }

      if (externallyAborted || externalSignal?.aborted) throw abortedError();
      if (timedOut) throw timeoutError();
      return { response, payload };
    } catch (error) {
      if (externallyAborted || externalSignal?.aborted) throw abortedError();
      if (timedOut) throw timeoutError();
      if (error instanceof FeatureFlagsError) throw error;
      throw new FeatureFlagsError(
        "NETWORK",
        "Evaluation request failed due to a network error.",
      );
    } finally {
      runtime.clearTimeout(timeout);
      removeAbortListener();
    }
  }
}

/**
 * Create a synchronous client bound to the environment represented by its
 * raw ff_eval_ credential. Evaluations use the environment-scoped API.
 */
export const createFeatureFlagsClient: CreateFeatureFlagsClient = (
  options: FeatureFlagsClientOptions,
): FeatureFlagsClient => {
  return new EnvironmentScopedFeatureFlagsClient(validateOptions(options));
};
