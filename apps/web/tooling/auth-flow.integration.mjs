import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";

import { createAuthTokenVerifier } from "../../api/dist/auth/auth-token-verifier.js";

const authOrigin = new URL(process.env.BETTER_AUTH_URL ?? "");
const baseUrl = new URL(process.env.AUTH_TEST_BASE_URL ?? authOrigin);
const databaseUrl = process.env.AUTH_DATABASE_URL;
const audience = process.env.AUTH_JWT_AUDIENCE;

assert.ok(authOrigin.origin && ["http:", "https:"].includes(authOrigin.protocol), "BETTER_AUTH_URL must be an absolute HTTP(S) origin");
assert.ok(baseUrl.origin && ["http:", "https:"].includes(baseUrl.protocol), "AUTH_TEST_BASE_URL must be an absolute HTTP(S) origin");
assert.ok(databaseUrl, "AUTH_DATABASE_URL must be set");
assert.ok(audience, "AUTH_JWT_AUDIENCE must be set");

const pool = new Pool({
  connectionString: databaseUrl,
  max: 2,
  connectionTimeoutMillis: 5_000,
});

const apiUrl = (path) => new URL(`/api/auth/${path}`, baseUrl);
const authFetch = (path, options = {}) => {
  const headers = new Headers(options.headers);
  headers.set("origin", authOrigin.origin);
  return fetch(apiUrl(path), { ...options, headers });
};
const profileFetch = (cookieHeader) =>
  fetch(new URL("/profile", baseUrl), {
    ...(cookieHeader ? { headers: { cookie: cookieHeader } } : {}),
    redirect: "manual",
  });
const email = `auth-flow-${randomUUID()}@example.test`;
const password = "ci-only-strong-password-006";
const name = "Auth Flow Test";

async function readJson(response, label) {
  assert.equal(
    response.status,
    200,
    `${label} returned HTTP ${response.status}; response body intentionally omitted`,
  );
  const contentType = response.headers.get("content-type") ?? "";
  assert.ok(contentType.includes("application/json"), `${label} did not return JSON`);
  return response.json();
}

async function assertProfileRedirectsToSignIn(cookieHeader, label) {
  const response = await profileFetch(cookieHeader);
  assert.ok(
    [302, 303, 307, 308].includes(response.status),
    `${label} profile request did not redirect; body intentionally omitted`,
  );
  assert.equal(response.headers.get("location"), "/sign-in");
}


async function expectPostgresError(operation, expectedCode, expectedConstraint, label) {
  await assert.rejects(
    operation,
    (error) => {
      assert.equal(error.code, expectedCode, `${label} returned an unexpected PostgreSQL error code`);
      if (expectedConstraint) {
        assert.equal(error.constraint, expectedConstraint, `${label} violated an unexpected constraint`);
      }
      return true;
    },
    label,
  );
}

async function verifyOrganizationModel(userId, cookieHeader) {
  const tableRows = await pool.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'auth'
      AND table_name IN ('organization', 'member', 'invitation')
  `);
  assert.deepEqual(
    tableRows.rows.map((row) => row.table_name).sort(),
    ["invitation", "member", "organization"],
    "Better Auth organization plugin did not create its canonical tables in the auth schema",
  );

  const duplicateDomainTables = await pool.query(`
    SELECT
      to_regclass('public.organization') AS organization_table,
      to_regclass('public.member') AS member_table,
      to_regclass('public.user') AS user_table
  `);
  assert.equal(duplicateDomainTables.rows[0].organization_table, null);
  assert.equal(duplicateDomainTables.rows[0].member_table, null);
  assert.equal(duplicateDomainTables.rows[0].user_table, null);

  const integrity = await pool.query(`
    SELECT
      EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'auth.member'::regclass
          AND conname = 'member_organization_user_unique'
          AND contype = 'u'
      ) AS membership_unique,
      to_regclass('auth.member_user_id_idx') IS NOT NULL AS user_lookup_index
  `);
  assert.equal(integrity.rows[0].membership_unique, true, "Membership pair uniqueness is not installed");
  assert.equal(integrity.rows[0].user_lookup_index, true, "Membership user lookup index is not installed");

  const firstOrganizationId = randomUUID();
  const secondOrganizationId = randomUUID();
  const firstSlug = `org-${randomUUID()}`;
  const secondSlug = `org-${randomUUID()}`;
  await pool.query(
    'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW())',
    [firstOrganizationId, "Organization One", firstSlug],
  );
  await pool.query(
    'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW())',
    [secondOrganizationId, "Organization Two", secondSlug],
  );

  await pool.query(
    'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") VALUES ($1, $2, $3, $4, NOW())',
    [randomUUID(), firstOrganizationId, userId, "owner"],
  );
  // A user may belong to more than one organization.
  await pool.query(
    'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") VALUES ($1, $2, $3, $4, NOW())',
    [randomUUID(), secondOrganizationId, userId, "member"],
  );

  await expectPostgresError(
    () => pool.query(
      'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") VALUES ($1, $2, $3, $4, NOW())',
      [randomUUID(), firstOrganizationId, userId, "member"],
    ),
    "23505",
    "member_organization_user_unique",
    "Duplicate user/organization membership",
  );
  await expectPostgresError(
    () => pool.query(
      'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") VALUES ($1, $2, $3, $4, NOW())',
      [randomUUID(), randomUUID(), userId, "member"],
    ),
    "23503",
    null,
    "Membership with a missing organization",
  );
  await expectPostgresError(
    () => pool.query(
      'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") VALUES ($1, $2, $3, $4, NOW())',
      [randomUUID(), firstOrganizationId, randomUUID(), "member"],
    ),
    "23503",
    null,
    "Membership with a missing user",
  );
  await expectPostgresError(
    () => pool.query(
      'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW())',
      [randomUUID(), "Duplicate slug", firstSlug],
    ),
    "23505",
    null,
    "Duplicate organization slug",
  );

  const deniedCreate = await authFetch("organization/create", {
    method: "POST",
    headers: {
      cookie: cookieHeader,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      name: "User Created Organization",
      slug: `user-create-${randomUUID()}`,
      // A client-supplied identity must not override the authenticated session.
      userId,
    }),
  });
  assert.equal(
    deniedCreate.status,
    403,
    "Authenticated users must not create organizations through the public Better Auth endpoint",
  );
  const organizationCount = await pool.query(
    'SELECT COUNT(*)::integer AS count FROM auth.organization WHERE "slug" LIKE $1',
    ["user-create-%"],
  );
  assert.equal(organizationCount.rows[0].count, 0, "A denied organization request persisted a row");

  // The plugin is also configured to prevent removal until the product has a
  // controlled lifecycle service. A valid owner session must not bypass it.
  const deniedDelete = await authFetch("organization/delete", {
    method: "POST",
    headers: {
      cookie: cookieHeader,
      "content-type": "application/json",
    },
    body: JSON.stringify({ organizationId: firstOrganizationId }),
  });
  assert.equal(
    deniedDelete.status,
    404,
    "Organization deletion must remain disabled until lifecycle services are implemented",
  );
  const organizationAfterDeniedDelete = await pool.query(
    'SELECT COUNT(*)::integer AS count FROM auth.organization WHERE "id" = $1',
    [firstOrganizationId],
  );
  assert.equal(organizationAfterDeniedDelete.rows[0].count, 1, "A denied organization deletion removed a row");
}

async function main() {
  try {
    // Auto sign-in is disabled. A new registration must not create an
    // authenticated web session or expose the protected profile.
    const signup = await authFetch("sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, email, password }),
    });
    await readJson(signup, "Registration");

    const createdUser = await pool.query(
      'SELECT "id", "name", "email" FROM auth."user" WHERE "email" = $1',
      [email],
    );
    assert.equal(createdUser.rowCount, 1, "Registration did not persist exactly one user");
    const user = createdUser.rows[0];
    assert.equal(user.name, name);
    assert.equal(user.email, email);
    assert.equal(typeof user.id, "string");

    const anonymousSession = await readJson(
      await authFetch("get-session"),
      "Anonymous cookie session",
    );
    assert.equal(anonymousSession, null, "A signed-out request unexpectedly resolved a session");
    await assertProfileRedirectsToSignIn(undefined, "Signed-out");

    const signin = await authFetch("sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, rememberMe: true }),
    });
    await readJson(signin, "Sign-in");

    const setCookies = typeof signin.headers.getSetCookie === "function"
      ? signin.headers.getSetCookie()
      : [signin.headers.get("set-cookie") ?? ""];
    const cookieHeader = setCookies
      .map((value) => value.split(";", 1)[0])
      .filter((value) => value.length > 0)
      .join("; ");
    assert.match(cookieHeader, /(?:__Secure-)?better-auth\.session_token=/, "Sign-in did not issue the Better Auth session cookie");

    const sessionResponse = await authFetch("get-session", {
      headers: { cookie: cookieHeader },
    });
    const sessionData = await readJson(sessionResponse, "Cookie session");
    assert.equal(sessionData.user?.id, user.id, "Cookie session resolved a different user");

    await verifyOrganizationModel(user.id, cookieHeader);

    const profileResponse = await profileFetch(cookieHeader);
    assert.equal(
      profileResponse.status,
      200,
      `Signed-in profile returned HTTP ${profileResponse.status}; response body intentionally omitted`,
    );
    const profileHtml = await profileResponse.text();
    assert.ok(profileHtml.includes("Your profile"), "Profile page did not render its heading");
    assert.ok(profileHtml.includes(name), "Profile page did not render the signed-in account name");
    assert.ok(profileHtml.includes(email), "Profile page did not render the signed-in account email");
    assert.ok(profileHtml.includes("Not verified"), "Profile page did not render the account verification state");
    assert.ok(profileHtml.includes("Sign out"), "Profile page did not render the sign-out control");

    const sessionRows = await pool.query(
      'SELECT "id" FROM auth."session" WHERE "userId" = $1',
      [user.id],
    );
    assert.ok(sessionRows.rowCount >= 1, "Sign-in did not persist a session row");

    const tokenResponse = await authFetch("token", {
      headers: { cookie: cookieHeader },
    });
    const tokenData = await readJson(tokenResponse, "JWT token endpoint");
    assert.equal(typeof tokenData.token, "string");
    assert.ok(tokenData.token.split(".").length === 3, "JWT token is not a compact signed JWT");

    const jwksResponse = await authFetch("jwks");
    const jwks = await readJson(jwksResponse, "JWKS endpoint");
    assert.ok(Array.isArray(jwks.keys) && jwks.keys.length >= 1, "JWKS endpoint did not return a public key");
    assert.ok(jwks.keys.some((key) => key.kty === "OKP" && key.crv === "Ed25519" && typeof key.kid === "string"), "JWKS did not expose the configured EdDSA key");

    const privateKeyRows = await pool.query(
      'SELECT "id" FROM auth."jwks" WHERE "publicKey" IS NOT NULL AND "privateKey" IS NOT NULL',
    );
    assert.ok(privateKeyRows.rowCount >= 1, "JWT plugin did not persist a signing key pair");

    const verifyToken = createAuthTokenVerifier({
      authJwksUrl: apiUrl("jwks").toString(),
      authJwtIssuer: authOrigin.origin,
      authJwtAudience: audience,
    });
    const principal = await verifyToken(tokenData.token);
    assert.deepEqual(principal, { subject: user.id });

    const signout = await authFetch("sign-out", {
      method: "POST",
      headers: {
        cookie: cookieHeader,
        "content-type": "application/json",
      },
      body: JSON.stringify({}),
    });
    const signoutData = await readJson(signout, "Sign-out");
    assert.equal(signoutData.success, true, "Better Auth did not confirm sign-out");

    const sessionAfterSignOut = await readJson(
      await authFetch("get-session", {
        headers: { cookie: cookieHeader },
      }),
      "Session after sign-out",
    );
    assert.equal(sessionAfterSignOut, null, "The signed-out cookie still resolves a valid session");

    const remainingSessions = await pool.query(
      'SELECT "id" FROM auth."session" WHERE "userId" = $1',
      [user.id],
    );
    assert.equal(remainingSessions.rowCount, 0, "Sign-out did not delete the persisted session");

    await assertProfileRedirectsToSignIn(cookieHeader, "Signed-out after sign-out");

    console.log("Better Auth registration, organization/membership integrity, profile/session resolution, sign-out revocation, and API JWT/JWKS verification passed.");
  } finally {
    await pool.end();
  }
}

await main();
