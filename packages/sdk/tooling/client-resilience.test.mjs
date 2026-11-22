import assert from "node:assert/strict";
import test from "node:test";

import { createFeatureFlagsClient, FeatureFlagsError } from "../dist/index.js";

const credential = `ff_eval_${"c".repeat(43)}`;
const apiUrl = "https://api.example.test/v1";
const originalFetch = globalThis.fetch;
const originalSetTimeout = globalThis.setTimeout;
const originalClearTimeout = globalThis.clearTimeout;
const originalNow = Date.now;

function makeClient() {
  return createFeatureFlagsClient({ apiUrl, credential });
}

function setFetch(t, implementation) {
  globalThis.fetch = implementation;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
}

function jsonResponse(body, status = 200, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return headers[name.toLowerCase()] ?? null;
      },
    },
    async json() {
      return body;
    },
  };
}

function useFastTimers(t) {
  const scheduled = [];
  let nextId = 0;
  globalThis.setTimeout = (callback, delay) => {
    const handle = { id: ++nextId, active: true };
    scheduled.push(delay);
    if (delay < 5_000) {
      queueMicrotask(() => {
        if (handle.active) {
          handle.active = false;
          callback();
        }
      });
    }
    return handle;
  };
  globalThis.clearTimeout = (handle) => {
    if (handle && typeof handle === "object") handle.active = false;
  };
  t.after(() => {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  });
  return scheduled;
}

test("caches successful evaluations per client while applying each caller's DEFAULT value", async (t) => {
  let calls = 0;
  let now = 100_000;
  Date.now = () => now;
  t.after(() => {
    Date.now = originalNow;
  });
  setFetch(t, async () => {
    calls += 1;
    return jsonResponse({
      flagKey: "checkout-v2",
      value: false,
      reason: "DEFAULT",
    });
  });

  const sdk = makeClient();
  assert.equal(
    await sdk.evaluateBoolean("checkout-v2", { userId: "user-1" }, true),
    true,
  );
  assert.equal(
    await sdk.evaluateBoolean("checkout-v2", { userId: "user-1" }, false),
    false,
  );
  assert.equal(calls, 1, "the cached API response must not cache the first caller's default");

  now += 30_001;
  assert.equal(
    await sdk.evaluateBoolean("checkout-v2", { userId: "user-1" }, true),
    true,
  );
  assert.equal(calls, 2, "an expired cache entry must be fetched again");
});

test("coalesces concurrent identical default-option evaluations", async (t) => {
  let calls = 0;
  let finish;
  setFetch(t, () => {
    calls += 1;
    return new Promise((resolve) => {
      finish = resolve;
    });
  });

  const sdk = makeClient();
  const first = sdk.evaluateBoolean("checkout-v2", { userId: "user-2" }, true);
  const second = sdk.evaluateBoolean("checkout-v2", { userId: "user-2" }, false);
  await Promise.resolve();
  assert.equal(calls, 1);

  finish(jsonResponse({
    flagKey: "checkout-v2",
    value: false,
    reason: "DEFAULT",
  }));
  assert.deepEqual(await Promise.all([first, second]), [true, false]);
});

test("retries transient network errors with bounded exponential backoff", async (t) => {
  const delays = useFastTimers(t);
  let calls = 0;
  setFetch(t, async () => {
    calls += 1;
    if (calls < 3) throw new TypeError("private transport detail");
    return jsonResponse({
      flagKey: "checkout-v2",
      value: true,
      reason: "CONFIGURED",
    });
  });

  assert.equal(
    await makeClient().evaluateBoolean("checkout-v2", { userId: "user-3" }, false),
    true,
  );
  assert.equal(calls, 3);
  assert.ok(delays.includes(100));
  assert.ok(delays.includes(200));
});

test("honours Retry-After for rate limiting before retrying", async (t) => {
  const delays = useFastTimers(t);
  let calls = 0;
  setFetch(t, async () => {
    calls += 1;
    if (calls === 1) {
      return jsonResponse({ secret: credential }, 429, { "retry-after": "2" });
    }
    return jsonResponse({
      flagKey: "checkout-v2",
      value: true,
      reason: "ROLLOUT",
    });
  });

  assert.equal(
    await makeClient().evaluateBoolean("checkout-v2", { userId: "user-4" }, false),
    true,
  );
  assert.equal(calls, 2);
  assert.ok(delays.includes(2_000));
});

test("does not retry a 429 response without Retry-After and exposes typed safe metadata", async (t) => {
  let calls = 0;
  setFetch(t, async () => {
    calls += 1;
    return jsonResponse({ secret: credential }, 429);
  });

  await assert.rejects(
    makeClient().evaluateBoolean("checkout-v2", { userId: "user-5" }, false),
    (error) => {
      assert.ok(error instanceof FeatureFlagsError);
      assert.equal(error.code, "RATE_LIMITED");
      assert.equal(error.status, 429);
      assert.equal(error.message.includes(credential), false);
      assert.equal(error.message.includes("secret"), false);
      return true;
    },
  );
  assert.equal(calls, 1);
});

test("classifies authentication failures and never reads HTTP error bodies", async (t) => {
  let calls = 0;
  let bodyRead = false;
  setFetch(t, async () => {
    calls += 1;
    return {
      ok: false,
      status: 401,
      headers: { get: () => null },
      async json() {
        bodyRead = true;
        return { secret: credential };
      },
    };
  });

  await assert.rejects(
    makeClient().evaluateBoolean("checkout-v2", { userId: "user-6" }, false),
    (error) => {
      assert.ok(error instanceof FeatureFlagsError);
      assert.equal(error.code, "AUTHENTICATION");
      assert.equal(error.status, 401);
      assert.equal(error.message.includes(credential), false);
      return true;
    },
  );
  assert.equal(calls, 1);
  assert.equal(bodyRead, false);
});

test("retries server failures at most twice, then returns a typed server error", async (t) => {
  useFastTimers(t);
  let calls = 0;
  setFetch(t, async () => {
    calls += 1;
    return jsonResponse({ secret: credential }, 503);
  });

  await assert.rejects(
    makeClient().evaluateBoolean("checkout-v2", { userId: "user-7" }, false),
    (error) => {
      assert.ok(error instanceof FeatureFlagsError);
      assert.equal(error.code, "SERVER");
      assert.equal(error.status, 503);
      assert.equal(error.message.includes(credential), false);
      return true;
    },
  );
  assert.equal(calls, 3);
});

test("wraps invalid JSON and malformed success payloads without retrying", async (t) => {
  let calls = 0;
  setFetch(t, async () => {
    calls += 1;
    return {
      ok: true,
      status: 200,
      async json() {
        throw new SyntaxError("response may contain private server details");
      },
    };
  });

  await assert.rejects(
    makeClient().evaluateBoolean("checkout-v2", { userId: "user-8" }, false),
    (error) => error instanceof FeatureFlagsError && error.code === "INVALID_RESPONSE",
  );
  assert.equal(calls, 1);

  setFetch(t, async () => {
    calls += 1;
    return jsonResponse({
      flagKey: "different-flag",
      value: true,
      reason: "CONFIGURED",
    });
  });
  await assert.rejects(
    makeClient().evaluateBoolean("checkout-v2", { userId: "user-8" }, false),
    (error) => error instanceof FeatureFlagsError && error.code === "INVALID_RESPONSE",
  );
  assert.equal(calls, 2);
});

test("retries request timeouts and reports TIMEOUT after the retry budget", async (t) => {
  useFastTimers(t);
  let calls = 0;
  setFetch(t, (_url, init) => {
    calls += 1;
    return new Promise((_resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(new Error("aborted")));
    });
  });

  await assert.rejects(
    makeClient().evaluateBoolean(
      "checkout-v2",
      { userId: "user-9" },
      false,
      { timeoutMs: 25 },
    ),
    (error) => error instanceof FeatureFlagsError && error.code === "TIMEOUT",
  );
  assert.equal(calls, 3);
});

test("propagates a caller AbortSignal and never retries an aborted request", async (t) => {
  let calls = 0;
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
  setFetch(t, (_url, init) => {
    calls += 1;
    return new Promise((_resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(new Error("aborted")));
      queueMicrotask(() => {
        signal.aborted = true;
        for (const listener of [...listeners]) listener();
      });
    });
  });

  await assert.rejects(
    makeClient().evaluateBoolean(
      "checkout-v2",
      { userId: "user-10" },
      false,
      { signal },
    ),
    (error) => error instanceof FeatureFlagsError && error.code === "ABORTED",
  );
  assert.equal(calls, 1);
});

test("rejects pre-aborted calls and invalid timeout values before transport", async (t) => {
  let calls = 0;
  setFetch(t, async () => {
    calls += 1;
    return jsonResponse({
      flagKey: "checkout-v2",
      value: true,
      reason: "CONFIGURED",
    });
  });

  await assert.rejects(
    makeClient().evaluateBoolean(
      "checkout-v2",
      { userId: "user-11" },
      false,
      { signal: { aborted: true } },
    ),
    (error) => error instanceof FeatureFlagsError && error.code === "ABORTED",
  );
  await assert.rejects(
    makeClient().evaluateBoolean(
      "checkout-v2",
      { userId: "user-11" },
      false,
      { timeoutMs: 0 },
    ),
    TypeError,
  );
  assert.equal(calls, 0);
});

test("does not cache rejected evaluations", async (t) => {
  let calls = 0;
  setFetch(t, async () => {
    calls += 1;
    if (calls === 1) return jsonResponse({ secret: true }, 401);
    return jsonResponse({
      flagKey: "checkout-v2",
      value: true,
      reason: "CONFIGURED",
    });
  });

  const sdk = makeClient();
  await assert.rejects(
    sdk.evaluateBoolean("checkout-v2", { userId: "user-12" }, false),
    (error) => error instanceof FeatureFlagsError && error.code === "AUTHENTICATION",
  );
  assert.equal(
    await sdk.evaluateBoolean("checkout-v2", { userId: "user-12" }, false),
    true,
  );
  assert.equal(calls, 2);
});
