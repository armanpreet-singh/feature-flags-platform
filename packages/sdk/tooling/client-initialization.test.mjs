import assert from "node:assert/strict";
import test from "node:test";

import { createFeatureFlagsClient } from "../dist/index.js";
import { normalizeApiUrl } from "../dist/client.js";

const credential = `ff_eval_${"a".repeat(43)}`;
const validOptions = () => ({
  apiUrl: "https://api.example.test/v1/",
  credential,
});

test("exports a synchronous factory and returns an immutable environment client", () => {
  const options = validOptions();
  const before = { ...options };
  const client = createFeatureFlagsClient(options);

  assert.equal(typeof client.evaluateBoolean, "function");
  assert.equal(Object.isFrozen(client), true);
  assert.deepEqual(Reflect.ownKeys(client), []);
  assert.equal(JSON.stringify(client), "{}");
  assert.deepEqual(options, before);
  assert.equal(JSON.stringify(client).includes(credential), false);
});

test("accepts absolute HTTP and HTTPS API base URLs", () => {
  assert.doesNotThrow(() =>
    createFeatureFlagsClient({ apiUrl: "http://localhost:4000", credential }),
  );
  assert.doesNotThrow(() =>
    createFeatureFlagsClient({ apiUrl: "https://api.example.test/platform/v1/", credential }),
  );
});

test("normalizes trailing separators and preserves an API path prefix", () => {
  assert.equal(normalizeApiUrl("https://api.example.test/v1/"), "https://api.example.test/v1");
  assert.equal(normalizeApiUrl("http://localhost:4000/"), "http://localhost:4000");
});

test("rejects non-absolute, non-HTTP(S), or ambiguous API URLs", () => {
  for (const apiUrl of [
    "",
    " https://api.example.test",
    "https://api.example.test ",
    "/api",
    "api.example.test",
    "ftp://api.example.test",
    "file:///tmp/api",
    "https://user:password@api.example.test",
    "https://api.example.test?tenant=other",
    "https://api.example.test#fragment",
    "https://api.example.test/evaluation",
    "https://api.example.test/v1/evaluation/",
  ]) {
    assert.throws(
      () => createFeatureFlagsClient({ apiUrl, credential }),
      TypeError,
      `expected apiUrl to be rejected: ${apiUrl}`,
    );
  }
});

test("requires the raw ff_eval_ credential in the exact server-issued format", () => {
  for (const invalidCredential of [
    "",
    "management-jwt",
    `Bearer ${credential}`,
    "ff_eval_short",
    `ff_eval_${"a".repeat(42)}`,
    `ff_eval_${"a".repeat(44)}`,
    `ff_eval_${"a".repeat(42)}!`,
  ]) {
    assert.throws(
      () => createFeatureFlagsClient({ apiUrl: "https://api.example.test", credential: invalidCredential }),
      TypeError,
    );
  }

  assert.doesNotThrow(() =>
    createFeatureFlagsClient({
      apiUrl: "https://api.example.test",
      credential: `ff_eval_${"A_".repeat(21)}A`,
    }),
  );
});

test("rejects missing, inherited, accessor and extra tenant-selector options", () => {
  const inherited = Object.assign(Object.create({ apiUrl: "https://api.example.test" }), {
    credential,
  });
  const accessor = {
    credential,
    get apiUrl() {
      throw new Error("getter must not execute");
    },
  };

  for (const options of [
    null,
    [],
    {},
    { apiUrl: "https://api.example.test" },
    { credential },
    { ...validOptions(), environmentId: "caller-selected" },
    inherited,
    accessor,
  ]) {
    assert.throws(() => createFeatureFlagsClient(options), TypeError);
  }
});

test("keeps evaluation explicitly unavailable until SDK-004 without exposing the credential", async () => {
  const client = createFeatureFlagsClient(validOptions());

  await assert.rejects(
    client.evaluateBoolean("checkout", { userId: "user-1" }, false),
    (error) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /SDK-004/);
      assert.equal(error.message.includes(credential), false);
      return true;
    },
  );
});
