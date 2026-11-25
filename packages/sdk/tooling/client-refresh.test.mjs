import assert from "node:assert/strict";
import test from "node:test";

import { createFeatureFlagsClient, FeatureFlagsError } from "../dist/index.js";

const credential = `ff_eval_${"r".repeat(43)}`;
const apiUrl = "https://api.example.test/v1";
const originalFetch = globalThis.fetch;
const originalSetTimeout = globalThis.setTimeout;
const originalClearTimeout = globalThis.clearTimeout;

function setFetch(t, implementation) {
  globalThis.fetch = implementation;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
}

function jsonResponse(value) {
  return {
    ok: true,
    status: 200,
    async json() {
      return value;
    },
  };
}

function streamResponse(reader, status = 200, contentType = "text/event-stream; charset=utf-8") {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return name.toLowerCase() === "content-type" ? contentType : null;
      },
    },
    body: {
      getReader() {
        return reader;
      },
    },
  };
}

function makeReader() {
  const queue = [];
  const waiters = [];
  let ended = false;
  let cancelled = false;

  function settle(result) {
    const waiter = waiters.shift();
    if (waiter) waiter(result);
    else queue.push(result);
  }

  return {
    get cancelled() {
      return cancelled;
    },
    push(value) {
      settle({ done: false, value: new TextEncoder().encode(value) });
    },
    finish() {
      if (ended) return;
      ended = true;
      while (waiters.length > 0) waiters.shift()({ done: true });
    },
    async read() {
      if (queue.length > 0) return queue.shift();
      if (ended) return { done: true };
      return new Promise((resolve) => waiters.push(resolve));
    },
    async cancel() {
      cancelled = true;
      this.finish();
    },
    releaseLock() {},
  };
}

async function eventually(predicate, message = "condition did not become true") {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.fail(message);
}

function makeClient() {
  return createFeatureFlagsClient({ apiUrl, credential });
}

test("uses authenticated Fetch streaming, strictly parses refresh events and invalidates cached evaluations", async (t) => {
  const requests = [];
  let evaluationValue = false;
  let postCalls = 0;
  const reader = makeReader();
  setFetch(t, async (url, init) => {
    requests.push({ url, init });
    if (init.method === "GET") return streamResponse(reader);
    postCalls += 1;
    return jsonResponse({
      flagKey: "checkout-v2",
      value: evaluationValue,
      reason: "CONFIGURED",
    });
  });

  const sdk = makeClient();
  assert.equal(await sdk.evaluateBoolean("checkout-v2", { userId: "user-1" }, false), false);
  assert.equal(await sdk.evaluateBoolean("checkout-v2", { userId: "user-1" }, false), false);
  assert.equal(postCalls, 1, "the initial evaluation should be cached");

  const notifications = [];
  const errors = [];
  const subscription = sdk.subscribeToRefresh(
    () => notifications.push("refresh"),
    { onError: (error) => errors.push(error) },
  );
  await eventually(() => requests.some((request) => request.init.method === "GET"));
  await eventually(() => notifications.length === 1, "initial connection should invalidate once");

  const getRequest = requests.find((request) => request.init.method === "GET");
  assert.equal(getRequest.url, "https://api.example.test/v1/evaluation/events");
  assert.equal(getRequest.init.redirect, "error");
  assert.deepEqual(getRequest.init.headers, {
    accept: "text/event-stream",
    authorization: `Bearer ${credential}`,
  });
  assert.equal(getRequest.url.includes(credential), false);

  evaluationValue = true;
  assert.equal(await sdk.evaluateBoolean("checkout-v2", { userId: "user-1" }, false), true);
  assert.equal(postCalls, 2, "connection establishment must invalidate the previous evaluation");

  reader.push(': keep-alive\n\nevent: unknown.event\ndata: {"type":"evaluation.refresh","version":1}\n\n');
  reader.push('event: evaluation.refresh\ndata: {"type":"evaluation.refresh","version":1,"flagKey":"private"}\n\n');
  reader.push("event: evaluation.ref");
  reader.push('resh\ndata: {"type":"evaluation.refresh","version":1}');
  reader.push("\n\n");
  await eventually(() => notifications.length === 2, "only a strict refresh event should notify");

  assert.equal(await sdk.evaluateBoolean("checkout-v2", { userId: "user-1" }, false), true);
  assert.equal(postCalls, 3, "a refresh event must invalidate the per-client cache");
  assert.equal(await sdk.evaluateBoolean("checkout-v2", { userId: "user-1" }, false), true);
  assert.equal(postCalls, 3, "the refreshed evaluation should be cached again");
  assert.deepEqual(errors, []);

  subscription.close();
  assert.equal(subscription.closed, true);
  await eventually(() => reader.cancelled);
});

test("treats Fetch redirect rejection as a failed refresh connection", async (t) => {
  let calls = 0;
  let notifications = 0;
  const reader = makeReader();
  setFetch(t, async (_url, init) => {
    calls += 1;
    if (init.redirect === "error") throw new TypeError("redirect blocked");
    return streamResponse(reader);
  });

  const subscription = makeClient().subscribeToRefresh(() => {
    notifications += 1;
  });
  t.after(() => subscription.close());

  await eventually(() => calls === 1);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(notifications, 0, "a blocked redirect must not establish an authenticated stream");
  assert.equal(subscription.closed, false, "a transport failure remains eligible for bounded reconnect");
  subscription.close();
});

test("reconnects after an interrupted stream with bounded exponential backoff and refreshes after reconnect", async (t) => {
  const scheduled = [];
  globalThis.setTimeout = (callback, delay) => {
    const timer = { delay, cleared: false, fire: undefined };
    timer.fire = () => {
      if (timer.cleared) return;
      timer.cleared = true;
      callback();
    };
    scheduled.push(timer);
    return timer;
  };
  globalThis.clearTimeout = (timer) => {
    if (timer && typeof timer === "object") timer.cleared = true;
  };
  t.after(() => {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  });

  const readers = [makeReader(), makeReader()];
  const requests = [];
  setFetch(t, async (url, init) => {
    requests.push({ url, init });
    return streamResponse(readers[requests.filter((request) => request.init.method === "GET").length - 1]);
  });

  const notifications = [];
  const subscription = makeClient().subscribeToRefresh(() => notifications.push("refresh"));
  await eventually(() => requests.length === 1);
  await eventually(() => notifications.length === 1);
  readers[0].finish();

  await eventually(() => scheduled.length === 1, "EOF should schedule reconnect");
  assert.equal(scheduled[0].delay, 250);
  scheduled[0].fire();
  await eventually(() => requests.length === 2);
  await eventually(() => notifications.length === 2, "reconnect should force an immediate refresh");

  assert.ok(requests.every((request) => request.url.endsWith("/evaluation/events")));
  assert.ok(requests.every((request) => request.init.redirect === "error"));
  assert.ok(requests.every((request) => request.init.headers.authorization === `Bearer ${credential}`));
  subscription.close();
  assert.equal(subscription.closed, true);
  await eventually(() => readers[1].cancelled);
  assert.equal(scheduled.some((timer) => !timer.cleared), false);
});

test("retries transient connection failures before the first successful stream", async (t) => {
  const scheduled = [];
  globalThis.setTimeout = (callback, delay) => {
    const timer = { delay, cleared: false, fire: undefined };
    timer.fire = () => {
      if (timer.cleared) return;
      timer.cleared = true;
      callback();
    };
    scheduled.push(timer);
    return timer;
  };
  globalThis.clearTimeout = (timer) => {
    if (timer && typeof timer === "object") timer.cleared = true;
  };
  t.after(() => {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  });

  const reader = makeReader();
  let getCalls = 0;
  setFetch(t, async (_url, init) => {
    if (init.method !== "GET") throw new Error("unexpected method");
    getCalls += 1;
    if (getCalls === 1) throw new TypeError("private socket details");
    return streamResponse(reader);
  });

  const notifications = [];
  const subscription = makeClient().subscribeToRefresh(() => notifications.push("refresh"));
  await eventually(() => getCalls === 1);
  await eventually(() => scheduled.length === 1);
  assert.equal(scheduled[0].delay, 250);
  scheduled[0].fire();
  await eventually(() => getCalls === 2);
  await eventually(() => notifications.length === 1);
  subscription.close();
  assert.equal(subscription.closed, true);
});

test("honours bounded Retry-After before retrying a transient SSE response", async (t) => {
  const scheduled = [];
  globalThis.setTimeout = (callback, delay) => {
    const timer = { delay, cleared: false, fire: undefined };
    timer.fire = () => {
      if (timer.cleared) return;
      timer.cleared = true;
      callback();
    };
    scheduled.push(timer);
    return timer;
  };
  globalThis.clearTimeout = (timer) => {
    if (timer && typeof timer === "object") timer.cleared = true;
  };
  t.after(() => {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  });

  const reader = makeReader();
  let calls = 0;
  setFetch(t, async () => {
    calls += 1;
    if (calls === 1) {
      return {
        ok: false,
        status: 429,
        headers: { get: (name) => name.toLowerCase() === "retry-after" ? "3" : null },
      };
    }
    return streamResponse(reader);
  });

  const notifications = [];
  const subscription = makeClient().subscribeToRefresh(() => notifications.push("refresh"));
  await eventually(() => calls === 1);
  await eventually(() => scheduled.length === 1);
  assert.equal(scheduled[0].delay, 3_000, "the server Retry-After delay must be honoured");
  scheduled[0].fire();
  await eventually(() => calls === 2);
  await eventually(() => notifications.length === 1);
  subscription.close();
  assert.equal(subscription.closed, true);
  await eventually(() => reader.cancelled);
});

test("stops permanently on revoked credentials and reports sanitized authentication failure", async (t) => {
  let calls = 0;
  let reported;
  setFetch(t, async () => {
    calls += 1;
    return {
      ok: false,
      status: 401,
      headers: { get: () => null },
    };
  });

  const subscription = makeClient().subscribeToRefresh(() => {}, {
    onError: (error) => {
      reported = error;
    },
  });
  await eventually(() => subscription.closed);
  assert.ok(reported instanceof FeatureFlagsError);
  assert.equal(reported.code, "AUTHENTICATION");
  assert.equal(reported.status, 401);
  assert.equal(reported.message.includes(credential), false);
  assert.equal(calls, 1, "revoked credentials must not create an endless reconnect loop");
});

test("invalidates cached evaluations when the refresh stream rejects a revoked credential", async (t) => {
  let streamCalls = 0;
  let evaluationCalls = 0;
  let credentialRevoked = false;
  let reported;
  setFetch(t, async (_url, init) => {
    if (init.method === "GET") {
      streamCalls += 1;
      credentialRevoked = true;
      return {
        ok: false,
        status: 401,
        headers: { get: () => null },
      };
    }
    evaluationCalls += 1;
    if (credentialRevoked) {
      return {
        ok: false,
        status: 401,
        headers: { get: () => null },
      };
    }
    return jsonResponse({
      flagKey: "checkout-v2",
      value: true,
      reason: "CONFIGURED",
    });
  });

  const sdk = makeClient();
  assert.equal(await sdk.evaluateBoolean("checkout-v2", { userId: "revoked-user" }, false), true);
  const subscription = sdk.subscribeToRefresh(() => {}, {
    onError: (error) => {
      reported = error;
    },
  });
  await eventually(() => subscription.closed);
  assert.ok(reported instanceof FeatureFlagsError);
  assert.equal(reported.code, "AUTHENTICATION");
  assert.equal(reported.status, 401);

  await assert.rejects(
    sdk.evaluateBoolean("checkout-v2", { userId: "revoked-user" }, false),
    (error) => error instanceof FeatureFlagsError && error.code === "AUTHENTICATION" && error.status === 401,
  );
  assert.equal(streamCalls, 1, "revoked credentials must not trigger endless SSE reconnects");
  assert.equal(evaluationCalls, 2, "the post-revocation evaluation must reach the API rather than use cache");
});

test("rejects invalid stream media types without retrying", async (t) => {
  let calls = 0;
  let reported;
  setFetch(t, async () => {
    calls += 1;
    return streamResponse(makeReader(), 200, "application/json");
  });

  const subscription = makeClient().subscribeToRefresh(() => {}, {
    onError: (error) => {
      reported = error;
    },
  });
  await eventually(() => subscription.closed);
  assert.equal(calls, 1);
  assert.ok(reported instanceof FeatureFlagsError);
  assert.equal(reported.code, "INVALID_RESPONSE");
});

test("external AbortSignal closes the stream, cancels its reader and prevents reconnect", async (t) => {
  const listeners = new Set();
  const signal = {
    aborted: false,
    addEventListener(_type, listener) {
      listeners.add(listener);
    },
    removeEventListener(_type, listener) {
      listeners.delete(listener);
    },
  };
  const reader = makeReader();
  let calls = 0;
  setFetch(t, async () => {
    calls += 1;
    return streamResponse(reader);
  });

  const subscription = makeClient().subscribeToRefresh(() => {}, { signal });
  await eventually(() => calls === 1);
  signal.aborted = true;
  for (const listener of [...listeners]) listener();
  assert.equal(subscription.closed, true);
  await eventually(() => reader.cancelled);
  assert.equal(listeners.size, 0);
  assert.equal(calls, 1);
});

test("a refresh racing an in-flight evaluation prevents stale coalescing and cache writes", async (t) => {
  const resolvers = [];
  const streamReader = makeReader();
  let postCalls = 0;
  setFetch(t, async (_url, init) => {
    if (init.method === "GET") return streamResponse(streamReader);
    postCalls += 1;
    return new Promise((resolve) => resolvers.push(resolve));
  });

  const sdk = makeClient();
  const oldEvaluation = sdk.evaluateBoolean("checkout-v2", { userId: "user-2" }, false);
  await eventually(() => resolvers.length === 1);

  const notifications = [];
  const subscription = sdk.subscribeToRefresh(() => notifications.push("refresh"));
  await eventually(() => notifications.length === 1);

  const freshEvaluation = sdk.evaluateBoolean("checkout-v2", { userId: "user-2" }, false);
  await eventually(() => resolvers.length === 2, "in-flight coalescing must reset after invalidation");

  resolvers[0](jsonResponse({
    flagKey: "checkout-v2",
    value: false,
    reason: "CONFIGURED",
  }));
  assert.equal(await oldEvaluation, false);

  resolvers[1](jsonResponse({
    flagKey: "checkout-v2",
    value: true,
    reason: "CONFIGURED",
  }));
  assert.equal(await freshEvaluation, true);
  assert.equal(await sdk.evaluateBoolean("checkout-v2", { userId: "user-2" }, false), true);
  assert.equal(postCalls, 2, "the stale in-flight result must not overwrite the fresh cache entry");

  subscription.close();
  await eventually(() => streamReader.cancelled);
});
