import assert from "node:assert/strict";

const baseUrl = new URL(process.env.AUTH_TEST_BASE_URL ?? "");
const email = process.env.OPERATIONS_OPERATOR_TEST_EMAIL ?? "";
const password = process.env.OPERATIONS_OPERATOR_TEST_PASSWORD ?? "";

assert.equal(baseUrl.protocol, "http:", "The operations operator fixture must use local HTTP");
assert.ok(
  ["127.0.0.1", "localhost", "::1"].includes(baseUrl.hostname),
  "The operations operator fixture must not contact a public host",
);
assert.match(email, /^[^@\s]+@example\.test$/u, "The operator fixture must use an example.test address");
assert.ok(password.length >= 12 && password.length <= 128, "The operator fixture password must meet auth policy");

const response = await fetch(new URL("/api/auth/sign-up/email", baseUrl), {
  method: "POST",
  headers: {
    origin: baseUrl.origin,
    "content-type": "application/json",
  },
  body: JSON.stringify({
    name: "Operations Operator QA",
    email,
    password,
  }),
});

assert.ok(
  response.ok,
  `Operations operator fixture registration failed with HTTP ${response.status}`,
);
const payload = await response.json();
assert.equal(payload.user?.email, email, "The auth response did not identify the registered operator fixture");
assert.equal(typeof payload.user?.id, "string", "The auth response did not return the operator fixture ID");
assert.match(payload.user.id, /^[^\s,\u0000-\u001f\u007f]{1,256}$/u, "The operator fixture ID is not valid for the exact allowlist");

process.stdout.write(payload.user.id + "\n");
