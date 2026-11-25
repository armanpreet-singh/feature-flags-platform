import assert from "node:assert/strict";
import test from "node:test";

import { createFeatureFlagsClient, FeatureFlagsError } from "../dist/index.js";

const credential = `ff_eval_${"b".repeat(43)}`;
const apiUrl = "https://api.example.test/gateway/v1/";
const originalFetch = globalThis.fetch;
const client = () => createFeatureFlagsClient({ apiUrl, credential });

function setFetch(t, implementation) {
  globalThis.fetch = implementation;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
  };
}

test("sends only flag key and user context to the credential-scoped evaluation endpoint", async (t) => {
  let captured;
  setFetch(t, async (url, init) => {
    captured = { url, init };
    return jsonResponse({
      flagKey: "checkout-v2",
      value: true,
      reason: "CONFIGURED",
    });
  });

  const result = await client().evaluateBoolean(
    "checkout-v2",
    { userId: "user-42", attributes: { plan: "pro", beta: true } },
    false,
  );

  assert.equal(result, true);
  assert.equal(captured.url, "https://api.example.test/gateway/v1/evaluation");
  assert.equal(captured.init.method, "POST");
  assert.equal(captured.init.redirect, "error");
  assert.deepEqual(captured.init.headers, {
    accept: "application/json",
    authorization: `Bearer ${credential}`,
    "content-type": "application/json",
  });

  const body = JSON.parse(captured.init.body);
  assert.deepEqual(body, {
    flagKey: "checkout-v2",
    context: { userId: "user-42", attributes: { plan: "pro", beta: true } },
  });
  assert.equal(Object.hasOwn(body, "environmentId"), false);
  assert.equal(Object.hasOwn(body, "projectId"), false);
  assert.equal(captured.init.body.includes(credential), false);
});

test("surfaces Fetch redirect rejection as a transport failure", async (t) => {
  let calls = 0;
  setFetch(t, async (_url, init) => {
    calls += 1;
    if (init.redirect === "error") throw new TypeError("redirect blocked");
    return jsonResponse({
      flagKey: "checkout-v2",
      value: true,
      reason: "CONFIGURED",
    });
  });

  await assert.rejects(
    client().evaluateBoolean("checkout-v2", { userId: "redirect-user" }, false),
    (error) => error instanceof FeatureFlagsError && error.code === "NETWORK",
  );
  assert.ok(calls > 0);
});

test("returns the API Boolean for configured, rollout and targeting responses", async (t) => {
  const cases = [
    { reason: "CONFIGURED", value: true, expected: true },
    { reason: "CONFIGURED", value: false, expected: false },
    { reason: "ROLLOUT", value: true, expected: true },
    { reason: "ROLLOUT", value: false, expected: false },
    { reason: "TARGETING", value: true, expected: true },
    { reason: "TARGETING", value: false, expected: false },
  ];

  for (const item of cases) {
    globalThis.fetch = async () =>
      jsonResponse({
        flagKey: "checkout-v2",
        value: item.value,
        reason: item.reason,
      });
    assert.equal(
      await client().evaluateBoolean("checkout-v2", { userId: "user-42" }, true),
      item.expected,
      item.reason,
    );
  }

  t.after(() => {
    globalThis.fetch = originalFetch;
  });
});

test("maps DEFAULT responses to the caller default, independent of the response value", async (t) => {
  setFetch(t, async () =>
    jsonResponse({ flagKey: "missing-flag", value: false, reason: "DEFAULT" }),
  );

  const sdk = client();
  assert.equal(
    await sdk.evaluateBoolean("missing-flag", { userId: "user-42" }, true),
    true,
  );
  assert.equal(
    await sdk.evaluateBoolean("missing-flag", { userId: "user-42" }, false),
    false,
  );
});

test("rejects non-success HTTP responses without reading or exposing their body", async (t) => {
  let jsonCalled = false;
  setFetch(t, async () => ({
    ok: false,
    status: 401,
    async json() {
      jsonCalled = true;
      return { secret: credential };
    },
  }));

  await assert.rejects(
    client().evaluateBoolean("checkout-v2", { userId: "user-42" }, false),
    (error) => {
      assert.ok(error instanceof FeatureFlagsError);
      assert.equal(error.code, "AUTHENTICATION");
      assert.equal(error.status, 401);
      assert.equal(error.message.includes(credential), false);
      return true;
    },
  );
  assert.equal(jsonCalled, false);
});

test("rejects malformed, mismatched and unknown evaluation response shapes", async (t) => {
  const invalidResponses = [
    null,
    [],
    {},
    { flagKey: "checkout-v2", value: "true", reason: "CONFIGURED" },
    { flagKey: "checkout-v2", value: true, reason: "UNKNOWN" },
    { flagKey: "different-flag", value: true, reason: "CONFIGURED" },
    { flagKey: "checkout-v2", value: true },
    { flagKey: "checkout-v2", value: true, reason: "CONFIGURED", extra: true },
  ];

  const sdk = client();
  for (const payload of invalidResponses) {
    globalThis.fetch = async () => jsonResponse(payload);
    await assert.rejects(
      sdk.evaluateBoolean("checkout-v2", { userId: "user-42" }, false),
      (error) =>
        error instanceof Error &&
        error.message === "Evaluation API returned an invalid response.",
    );
  }

  t.after(() => {
    globalThis.fetch = originalFetch;
  });
});

test("classifies fetch and response JSON failures without silently using the caller default", async (t) => {
  const networkError = new TypeError("network unavailable");
  setFetch(t, async () => {
    throw networkError;
  });

  await assert.rejects(
    client().evaluateBoolean("checkout-v2", { userId: "user-42" }, true),
    (error) => error instanceof FeatureFlagsError && error.code === "NETWORK",
  );

  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    async json() {
      throw new SyntaxError("invalid JSON");
    },
  });

  await assert.rejects(
    client().evaluateBoolean("checkout-v2", { userId: "user-42" }, true),
    (error) => error instanceof FeatureFlagsError && error.code === "INVALID_RESPONSE",
  );
});

test("requires a Boolean caller default before making a request", async (t) => {
  let fetchCalled = false;
  setFetch(t, async () => {
    fetchCalled = true;
    return jsonResponse({ flagKey: "checkout-v2", value: true, reason: "CONFIGURED" });
  });

  await assert.rejects(
    client().evaluateBoolean("checkout-v2", { userId: "user-42" }, "not-boolean"),
    TypeError,
  );
  assert.equal(fetchCalled, false);
});

test("fails explicitly when no Fetch API exists in the runtime", async (t) => {
  const fetchDescriptor = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    writable: true,
    value: undefined,
  });
  t.after(() => {
    if (fetchDescriptor) Object.defineProperty(globalThis, "fetch", fetchDescriptor);
  });

  await assert.rejects(
    client().evaluateBoolean("checkout-v2", { userId: "user-42" }, false),
    (error) =>
      error instanceof Error &&
      error.message === "A Fetch API implementation is required to evaluate flags.",
  );
});
