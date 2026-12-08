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

async function authRequest(path, body) {
  return fetch(new URL(path, baseUrl), {
    method: "POST",
    headers: {
      origin: baseUrl.origin,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

async function readUserId(response, operation) {
  const payload = await response.json();
  assert.equal(
    typeof payload.user?.id,
    "string",
    operation + " did not return the operator fixture user ID",
  );
  assert.match(
    payload.user.id,
    /^[^\s,\u0000-\u001f\u007f]{1,256}$/u,
    "The operator fixture ID is not valid for the exact allowlist",
  );
  return payload.user.id;
}

// Reuse the disposable identity on workflow reruns against a retained database.
// If sign-in fails because the account is absent, register it once; after a
// registration race, retry sign-in rather than turning a duplicate into failure.
const signIn = await authRequest("/api/auth/sign-in/email", { email, password });
let operatorId = signIn.ok ? await readUserId(signIn, "Operator fixture sign-in") : null;

if (operatorId === null) {
  const signUp = await authRequest("/api/auth/sign-up/email", { name: "Operations Operator QA", email, password });
  if (signUp.ok) {
    operatorId = await readUserId(signUp, "Operator fixture registration");
  } else {
    const retrySignIn = await authRequest("/api/auth/sign-in/email", { email, password });
    assert.ok(
      retrySignIn.ok,
      `Operator fixture registration returned HTTP ${signUp.status}; existing-account sign-in returned HTTP ${retrySignIn.status}`,
    );
    operatorId = await readUserId(retrySignIn, "Operator fixture retry sign-in");
  }
}

process.stdout.write(operatorId + "\n");
