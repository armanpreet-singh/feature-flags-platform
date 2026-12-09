import assert from "node:assert/strict";
import { Pool } from "pg";

import { verifyAccountEmail } from "./email-verification-fixture.mjs";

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
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  connectionTimeoutMillis: 5_000,
});
try {
  const signIn = await authRequest("/api/auth/sign-in/email", { email, password });
  let operatorId = signIn.ok ? await readUserId(signIn, "Operator fixture sign-in") : null;

  if (operatorId === null) {
    // Verification is required before Better Auth will issue a session. Query
    // the disposable fixture database rather than trusting the privacy-safe
    // duplicate-registration response to disclose a user ID.
    const signUp = await authRequest("/api/auth/sign-up/email", { name: "Operations Operator QA", email, password });
    assert.ok(
      signUp.ok,
      `Operator fixture registration returned HTTP ${signUp.status}; response body intentionally omitted`,
    );
    const account = await pool.query(
      'SELECT "id", "emailVerified" FROM auth."user" WHERE "email" = $1 LIMIT 1',
      [email],
    );
    assert.equal(account.rowCount, 1, "The operations operator fixture account was not persisted");
    operatorId = account.rows[0].id;
    if (!account.rows[0].emailVerified) {
      await verifyAccountEmail({
        baseUrl,
        email,
        userId: operatorId,
        secret: process.env.BETTER_AUTH_SECRET,
      });
    }
    const verifiedSignIn = await authRequest("/api/auth/sign-in/email", { email, password });
    assert.ok(
      verifiedSignIn.ok,
      `Operations operator sign-in after verification returned HTTP ${verifiedSignIn.status}; body intentionally omitted`,
    );
    const verifiedUserId = await readUserId(verifiedSignIn, "Verified operator fixture sign-in");
    assert.equal(verifiedUserId, operatorId, "Verified sign-in resolved a different operator identity");
  }

  process.stdout.write(operatorId + "\n");
} finally {
  await pool.end();
}
