import {
  parseEvaluationRefreshEvent,
  EVALUATION_REFRESH_EVENT_TYPE,
} from "@feature-flags/contracts/realtime";
import type {
  FeatureFlagsAbortSignal,
  FeatureFlagsRefreshSubscription,
  FeatureFlagsRefreshSubscriptionOptions,
} from "@feature-flags/contracts/sdk";

import { FeatureFlagsError } from "./errors.js";

const INITIAL_RECONNECT_DELAY_MS = 250;
const MAX_RECONNECT_DELAY_MS = 30_000;
const MAX_RETRY_AFTER_MS = 30_000;
const MAX_INCOMPLETE_FRAME_CHARACTERS = 16_384;

interface RefreshAbortSignal {
  readonly aborted: boolean;
  addEventListener(
    type: "abort",
    listener: () => void,
    options?: { readonly once?: boolean },
  ): void;
  removeEventListener(type: "abort", listener: () => void): void;
}

interface RefreshAbortController {
  readonly signal: RefreshAbortSignal;
  abort(): void;
}

interface RefreshReader {
  read(): Promise<{ readonly done: boolean; readonly value?: Uint8Array }>;
  cancel(): Promise<unknown>;
  releaseLock?(): void;
}

interface RefreshBody {
  getReader(): RefreshReader;
}

interface RefreshResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly headers?: { get(name: string): string | null };
  readonly body?: RefreshBody | null;
}

interface RefreshFetchInit {
  readonly method: "GET";
  readonly headers: Readonly<Record<string, string>>;
  readonly redirect: "error";
  readonly signal: RefreshAbortSignal;
}

type RefreshFetch = (
  input: string,
  init: RefreshFetchInit,
) => Promise<RefreshResponse>;

interface RefreshDecoder {
  decode(
    input?: Uint8Array,
    options?: { readonly stream?: boolean },
  ): string;
}

interface RefreshRuntime {
  readonly fetch?: RefreshFetch;
  readonly AbortController?: new () => RefreshAbortController;
  readonly TextDecoder?: new () => RefreshDecoder;
  setTimeout(callback: () => void, delay: number): unknown;
  clearTimeout(handle: unknown): void;
}

interface ValidatedSubscriptionOptions {
  readonly signal: FeatureFlagsAbortSignal | undefined;
  readonly onError: ((error: Error) => void) | undefined;
}

interface SubscriptionState {
  closed: boolean;
  controller: RefreshAbortController | undefined;
  reader: RefreshReader | undefined;
  timer: unknown;
  finishDelay: (() => void) | undefined;
  removeAbortListener: () => void;
}

const runtime = globalThis as unknown as RefreshRuntime;

function validateSubscriptionOptions(
  input: FeatureFlagsRefreshSubscriptionOptions | undefined,
): ValidatedSubscriptionOptions {
  if (input === undefined) return { signal: undefined, onError: undefined };
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input)
  ) {
    throw new TypeError("Refresh subscription options must be a plain object.");
  }

  const prototype = Object.getPrototypeOf(input);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError("Refresh subscription options must be a plain object.");
  }

  const allowedKeys = ["signal", "onError"] as const;
  const keys = Reflect.ownKeys(input);
  if (
    keys.some((key) =>
      typeof key !== "string" ||
      !allowedKeys.includes(key as (typeof allowedKeys)[number]),
    )
  ) {
    throw new TypeError("Refresh subscription options contain an unsupported property.");
  }

  let signal: FeatureFlagsAbortSignal | undefined;
  let onError: ((error: Error) => void) | undefined;
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    if (!descriptor || !("value" in descriptor)) {
      throw new TypeError("Refresh subscription options must contain own data properties.");
    }
    if (key === "signal") {
      const value = descriptor.value;
      if (
        typeof value !== "object" ||
        value === null ||
        typeof (value as FeatureFlagsAbortSignal).aborted !== "boolean"
      ) {
        throw new TypeError("signal must be an AbortSignal.");
      }
      const methods = externalAbortMethods(value as FeatureFlagsAbortSignal);
      if (
        typeof methods?.addEventListener !== "function" ||
        typeof methods.removeEventListener !== "function"
      ) {
        throw new TypeError("signal must support abort event listeners.");
      }
      signal = value as FeatureFlagsAbortSignal;
    } else if (key === "onError") {
      if (descriptor.value !== undefined && typeof descriptor.value !== "function") {
        throw new TypeError("onError must be a function.");
      }
      onError = descriptor.value as ((error: Error) => void) | undefined;
    }
  }
  return { signal, onError };
}

function externalAbortMethods(signal: FeatureFlagsAbortSignal | undefined):
  | {
      addEventListener?: (
        type: "abort",
        listener: () => void,
        options?: { readonly once?: boolean },
      ) => void;
      removeEventListener?: (type: "abort", listener: () => void) => void;
    }
  | undefined {
  return signal as
    | (FeatureFlagsAbortSignal & {
        addEventListener?: (
          type: "abort",
          listener: () => void,
          options?: { readonly once?: boolean },
        ) => void;
        removeEventListener?: (type: "abort", listener: () => void) => void;
      })
    | undefined;
}

function retryAfterMs(response: RefreshResponse): number | undefined {
  try {
    const value = response.headers?.get("retry-after");
    if (!value || value.trim().length === 0) return undefined;
    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds * 1_000);
    const date = Date.parse(value);
    return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined;
  } catch {
    return undefined;
  }
}

function subscriptionHttpError(status: number, retryDelay: number | undefined): FeatureFlagsError {
  const details = {
    status,
    ...(retryDelay === undefined ? {} : { retryAfterMs: retryDelay }),
  };
  if (status === 401 || status === 403) {
    return new FeatureFlagsError(
      "AUTHENTICATION",
      `Evaluation event stream was rejected with HTTP ${status}.`,
      details,
    );
  }
  if (status === 429) {
    return new FeatureFlagsError(
      "RATE_LIMITED",
      "Evaluation event stream is temporarily rate limited.",
      details,
    );
  }
  if (status >= 500) {
    return new FeatureFlagsError(
      "SERVER",
      `Evaluation event stream failed with HTTP ${status}.`,
      details,
    );
  }
  return new FeatureFlagsError(
    "HTTP",
    `Evaluation event stream failed with HTTP ${status}.`,
    details,
  );
}

function findFrameBoundary(buffer: string): { readonly index: number; readonly length: number } | undefined {
  let selected: { index: number; length: number } | undefined;
  for (const delimiter of ["\r\n\r\n", "\n\n", "\r\r"]) {
    const index = buffer.indexOf(delimiter);
    if (index >= 0 && (!selected || index < selected.index)) {
      selected = { index, length: delimiter.length };
    }
  }
  return selected;
}

function parseRefreshFrame(frame: string): boolean {
  let eventName = "";
  const data: string[] = [];
  for (const line of frame.split(/\r\n|\r|\n/u)) {
    if (line.startsWith(":") || line.length === 0) continue;
    const separator = line.indexOf(":");
    const field = separator < 0 ? line : line.slice(0, separator);
    let value = separator < 0 ? "" : line.slice(separator + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") eventName = value;
    else if (field === "data") data.push(value);
  }

  if (eventName !== EVALUATION_REFRESH_EVENT_TYPE || data.length === 0) return false;
  try {
    return parseEvaluationRefreshEvent(JSON.parse(data.join("\n"))) !== null;
  } catch {
    return false;
  }
}

function notifyRefresh(
  onRefresh: () => void,
  invalidateCache: () => void,
  onError: ((error: Error) => void) | undefined,
): void {
  invalidateCache();
  try {
    onRefresh();
  } catch {
    try {
      onError?.(new Error("Refresh callback failed."));
    } catch {
      // Application callback errors are isolated from the transport lifecycle.
    }
  }
}

function notifyError(onError: ((error: Error) => void) | undefined, error: Error): void {
  try {
    onError?.(error);
  } catch {
    // Error handlers are user code and must not restart a terminal subscription.
  }
}

function waitBeforeReconnect(
  state: SubscriptionState,
  delayMs: number,
): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      state.timer = undefined;
      state.finishDelay = undefined;
      resolve();
    };
    state.finishDelay = finish;
    state.timer = runtime.setTimeout(finish, delayMs);
  });
}

function terminalFailure(
  state: SubscriptionState,
  onError: ((error: Error) => void) | undefined,
  error: Error,
): void {
  notifyError(onError, error);
  closeSubscription(state);
}

function closeSubscription(state: SubscriptionState): void {
  if (state.closed) return;
  state.closed = true;
  if (state.timer !== undefined) {
    runtime.clearTimeout(state.timer);
    state.timer = undefined;
  }
  state.finishDelay?.();
  state.controller?.abort();
  if (state.reader) {
    const reader = state.reader;
    state.reader = undefined;
    void reader.cancel().catch(() => undefined);
    try {
      reader.releaseLock?.();
    } catch {
      // A reader can already have been released by a completed stream.
    }
  }
  state.removeAbortListener();
}

async function consumeEventStream(
  reader: RefreshReader,
  decoder: RefreshDecoder,
  state: SubscriptionState,
  onRefresh: () => void,
  invalidateCache: () => void,
  onError: ((error: Error) => void) | undefined,
): Promise<void> {
  let buffer = "";
  for (;;) {
    const result = await reader.read();
    if (state.closed || result.done) return;
    if (result.value) {
      buffer += decoder.decode(result.value, { stream: true });
    }
    let boundary = findFrameBoundary(buffer);
    while (boundary) {
      const frame = buffer.slice(0, boundary.index);
      buffer = buffer.slice(boundary.index + boundary.length);
      if (parseRefreshFrame(frame)) {
        notifyRefresh(onRefresh, invalidateCache, onError);
      }
      boundary = findFrameBoundary(buffer);
    }
    if (buffer.length > MAX_INCOMPLETE_FRAME_CHARACTERS) {
      throw new FeatureFlagsError(
        "INVALID_RESPONSE",
        "Evaluation event stream returned an oversized event frame.",
      );
    }
  }
}

/**
 * Fetch-based SSE subscription. Fetch is required because the environment
 * credential must be supplied in Authorization; native EventSource cannot set
 * that header. Reconnects trigger an invalidation callback because the server
 * intentionally provides no replay.
 */
export function createRefreshSubscription(
  apiUrl: string,
  credential: string,
  onRefresh: () => void,
  input: FeatureFlagsRefreshSubscriptionOptions | undefined,
  invalidateCache: () => void,
): FeatureFlagsRefreshSubscription {
  if (typeof onRefresh !== "function") {
    throw new TypeError("onRefresh must be a function.");
  }
  const options = validateSubscriptionOptions(input);
  const state: SubscriptionState = {
    closed: false,
    controller: undefined,
    reader: undefined,
    timer: undefined,
    finishDelay: undefined,
    removeAbortListener: () => {},
  };

  const subscription: FeatureFlagsRefreshSubscription = Object.freeze({
    get closed() {
      return state.closed;
    },
    close: () => closeSubscription(state),
  });

  const abortMethods = externalAbortMethods(options.signal);
  if (options.signal?.aborted) {
    state.closed = true;
  } else if (abortMethods?.addEventListener) {
    const onAbort = () => closeSubscription(state);
    abortMethods.addEventListener("abort", onAbort, { once: true });
    state.removeAbortListener = () => abortMethods.removeEventListener?.("abort", onAbort);
  }

  const run = async () => {
    if (
      typeof runtime.fetch !== "function" ||
      typeof runtime.AbortController !== "function" ||
      typeof runtime.TextDecoder !== "function" ||
      typeof runtime.setTimeout !== "function" ||
      typeof runtime.clearTimeout !== "function"
    ) {
      terminalFailure(
        state,
        options.onError,
        new FeatureFlagsError(
          "UNSUPPORTED_RUNTIME",
          "This runtime does not provide the Fetch streaming, decoder, abort and timer APIs required by refresh subscriptions.",
        ),
      );
      return;
    }

    let reconnectDelay = INITIAL_RECONNECT_DELAY_MS;
    while (!state.closed) {
      let nextDelay = reconnectDelay;
      const controller = new runtime.AbortController();
      state.controller = controller;
      try {
        const response = await runtime.fetch.call(
          globalThis,
          `${apiUrl}/evaluation/events`,
          {
            method: "GET",
            headers: {
              accept: "text/event-stream",
              authorization: `Bearer ${credential}`,
            },
            redirect: "error",
            signal: controller.signal,
          },
        );
        if (state.closed) return;

        if (!response.ok) {
          const retryDelay = retryAfterMs(response);
          const error = subscriptionHttpError(response.status, retryDelay);
          if (
            response.status !== 408 &&
            response.status !== 429 &&
            response.status < 500
          ) {
            // Revocation must also invalidate cached evaluations and detach old work.
            if (response.status === 401 || response.status === 403) {
              invalidateCache();
            }
            terminalFailure(state, options.onError, error);
            return;
          }
          nextDelay = Math.min(
            MAX_RECONNECT_DELAY_MS,
            Math.max(reconnectDelay, retryDelay ?? 0),
          );
        } else {
          const contentType = response.headers?.get("content-type")?.toLowerCase() ?? "";
          if (contentType.split(";")[0]?.trim() !== "text/event-stream") {
            terminalFailure(
              state,
              options.onError,
              new FeatureFlagsError(
                "INVALID_RESPONSE",
                "Evaluation event stream did not return text/event-stream content.",
              ),
            );
            return;
          }
          if (!response.body || typeof response.body.getReader !== "function") {
            terminalFailure(
              state,
              options.onError,
              new FeatureFlagsError(
                "INVALID_RESPONSE",
                "Evaluation event stream did not provide a readable body.",
              ),
            );
            return;
          }

          const reader = response.body.getReader();
          state.reader = reader;
          // Refresh after the initial connect and every reconnect: no replay means
          // state may have changed while the client was not subscribed.
          notifyRefresh(onRefresh, invalidateCache, options.onError);

          try {
            await consumeEventStream(
              reader,
              new runtime.TextDecoder(),
              state,
              onRefresh,
              invalidateCache,
              options.onError,
            );
          } finally {
            if (state.reader === reader) state.reader = undefined;
            try {
              await reader.cancel();
            } catch {
              // The stream may have ended or been aborted before cancellation.
            }
            try {
              reader.releaseLock?.();
            } catch {
              // Ignore a reader that was already released or canceled.
            }
          }
        }
      } catch {
        if (state.closed) return;
        // Connection failures are retried without exposing transport error text.
      } finally {
        if (state.controller === controller) state.controller = undefined;
      }

      if (state.closed) return;
      await waitBeforeReconnect(state, nextDelay);
      reconnectDelay = Math.min(MAX_RECONNECT_DELAY_MS, Math.max(nextDelay, reconnectDelay) * 2);
    }
  };

  if (!state.closed) void run();
  return subscription;
}
