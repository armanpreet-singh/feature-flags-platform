import assert from "node:assert/strict";
import test from "node:test";

import { runExample } from "../examples/node-client.mjs";

const originalFetch = globalThis.fetch;
const credential = `ff_eval_${"d".repeat(43)}`;

function exampleEnvironment(overrides = {}) {
  return {
    FEATURE_FLAGS_API_URL: "https://api.example.test/v1/",
    FEATURE_FLAGS_EVALUATION_CREDENTIAL: credential,
    FEATURE_FLAGS_FLAG_KEY: "checkout-v2",
    FEATURE_FLAGS_USER_ID: "user-example-42",
    FEATURE_FLAGS_DEFAULT: "false",
    FEATURE_FLAGS_TIMEOUT_MS: "2500",
    ...overrides,
  };
}

function jsonResponse(body) {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    async json() {
      return body;
    },
  };
}

test("runs the Node SDK example against the authenticated evaluation endpoint", async (t) => {
  let captured;
  globalThis.fetch = async (url, init) => {
    captured = { url, init };
    return jsonResponse({
      flagKey: "checkout-v2",
      value: true,
      reason: "CONFIGURED",
    });
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const result = await runExample(exampleEnvironment());

  assert.deepEqual(result, { flagKey: "checkout-v2", enabled: true });
  assert.equal(captured.url, "https://api.example.test/v1/evaluation");
  assert.equal(captured.init.method, "POST");
  assert.equal(captured.init.headers.authorization, `Bearer ${credential}`);
  assert.deepEqual(JSON.parse(captured.init.body), {
    flagKey: "checkout-v2",
    context: { userId: "user-example-42" },
  });
  assert.equal(captured.init.body.includes(credential), false);
});

test("uses a safe false default when FEATURE_FLAGS_DEFAULT is omitted", async (t) => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return jsonResponse({
      flagKey: "checkout-v2",
      value: false,
      reason: "DEFAULT",
    });
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const environment = exampleEnvironment();
  delete environment.FEATURE_FLAGS_DEFAULT;
  assert.deepEqual(
    await runExample(environment),
    { flagKey: "checkout-v2", enabled: false },
  );
  assert.equal(calls, 1);
});

test("validates example configuration before making a request", async (t) => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return jsonResponse({
      flagKey: "checkout-v2",
      value: true,
      reason: "CONFIGURED",
    });
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  await assert.rejects(
    runExample(exampleEnvironment({ FEATURE_FLAGS_USER_ID: " " })),
    /FEATURE_FLAGS_USER_ID must be set/,
  );
  await assert.rejects(
    runExample(exampleEnvironment({ FEATURE_FLAGS_USER_ID: " user-42" })),
    /FEATURE_FLAGS_USER_ID must not include leading or trailing whitespace/,
  );
  await assert.rejects(
    runExample(exampleEnvironment({ FEATURE_FLAGS_DEFAULT: "yes" })),
    /FEATURE_FLAGS_DEFAULT must be either true or false/,
  );
  await assert.rejects(
    runExample(exampleEnvironment({ FEATURE_FLAGS_TIMEOUT_MS: "0" })),
    /FEATURE_FLAGS_TIMEOUT_MS must be an integer/,
  );
  assert.equal(calls, 0);
});
