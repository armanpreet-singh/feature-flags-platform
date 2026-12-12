import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { request as httpRequest } from "node:http";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Pool } from "pg";

import { createAuthTokenVerifier } from "../../api/dist/auth/auth-token-verifier.js";
import { buildPendingOrganizationInvitationQuery } from "../lib/pending-organization-invitation-manager.mjs";
import {
  assertValidPendingInvitationAdminIndex,
  PENDING_INVITATION_ADMIN_INDEX_CATALOG_QUERY,
  PENDING_INVITATION_ADMIN_INDEX_NAME,
  PENDING_INVITATION_ADMIN_INDEX_REGCLASS,
} from "./pending-invitation-admin-index.mjs";
import { verifyAccountEmail } from "./email-verification-fixture.mjs";
import { verifyOrganizationInvitationResendStore } from "./organization-invitation-resend-store.integration.mjs";

const authOrigin = new URL(process.env.BETTER_AUTH_URL ?? "");
const baseUrl = new URL(process.env.AUTH_TEST_BASE_URL ?? authOrigin);
const databaseUrl = process.env.AUTH_DATABASE_URL;
const audience = process.env.AUTH_JWT_AUDIENCE;

assert.ok(authOrigin.origin && ["http:", "https:"].includes(authOrigin.protocol), "BETTER_AUTH_URL must be an absolute HTTP(S) origin");
assert.ok(baseUrl.origin && ["http:", "https:"].includes(baseUrl.protocol), "AUTH_TEST_BASE_URL must be an absolute HTTP(S) origin");
assert.ok(databaseUrl, "AUTH_DATABASE_URL must be set");
assert.ok(audience, "AUTH_JWT_AUDIENCE must be set");

const execFileAsync = promisify(execFile);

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

function postWithStalledBody(url, headers) {
  return new Promise((resolve, reject) => {
    const request = httpRequest(url, { method: "POST", headers });
    const timeout = setTimeout(() => {
      request.destroy(new Error("Timed out waiting for the stalled-body response."));
    }, 15_000);
    request.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    request.once("response", (response) => {
      response.resume();
      response.once("error", (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      response.once("end", () => {
        clearTimeout(timeout);
        request.destroy();
        resolve(response.statusCode);
      });
    });
    request.write(" ");
  });
}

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

function runOrganizationConstraintApply() {
  const scriptPath = fileURLToPath(
    new URL("./apply-organization-constraints.mjs", import.meta.url),
  );
  return execFileSync(process.execPath, [scriptPath], {
    env: {
      ...process.env,
      AUTH_DATABASE_URL: databaseUrl,
      AUTH_DATABASE_URL_DIRECT: databaseUrl,
    },
    encoding: "utf8",
    timeout: 120_000,
  });
}

async function runOrganizationConstraintApplyAsync() {
  const scriptPath = fileURLToPath(
    new URL("./apply-organization-constraints.mjs", import.meta.url),
  );
  return execFileAsync(process.execPath, [scriptPath], {
    env: {
      ...process.env,
      AUTH_DATABASE_URL: databaseUrl,
      AUTH_DATABASE_URL_DIRECT: databaseUrl,
    },
    encoding: "utf8",
    timeout: 120_000,
  });
}

async function verifyPendingInvitationIndexRecovery(userId, organizationId) {
  const invitationIds = [randomUUID(), randomUUID()];
  const invitationEmails = [
    `index-recovery-one-${randomUUID()}@example.test`,
    `index-recovery-two-${randomUUID()}@example.test`,
  ];

  await pool.query(
    'INSERT INTO auth.invitation ("id", "email", "inviterId", "organizationId", "role", "status", "createdAt", "expiresAt") ' +
      "VALUES ($1, $2, $3, $4, 'member', 'pending', NOW(), NOW() + INTERVAL '7 days'), " +
      "($5, $6, $3, $4, 'member', 'pending', NOW(), NOW() + INTERVAL '7 days')",
    [
      invitationIds[0], invitationEmails[0], userId, organizationId,
      invitationIds[1], invitationEmails[1],
    ],
  );

  try {
    // Exercise the already-valid/idempotent branch and prove concurrent apply
    // invocations serialize around the absent-index check and concurrent build.
    runOrganizationConstraintApply();
    runOrganizationConstraintApply();
    await pool.query(
      `DROP INDEX CONCURRENTLY IF EXISTS ${PENDING_INVITATION_ADMIN_INDEX_REGCLASS}`,
    );
    await Promise.all([
      runOrganizationConstraintApplyAsync(),
      runOrganizationConstraintApplyAsync(),
    ]);
    const concurrentApplyIndex = await pool.query(
      PENDING_INVITATION_ADMIN_INDEX_CATALOG_QUERY,
      [PENDING_INVITATION_ADMIN_INDEX_REGCLASS],
    );
    assertValidPendingInvitationAdminIndex(concurrentApplyIndex);

    await pool.query(
      `DROP INDEX CONCURRENTLY IF EXISTS ${PENDING_INVITATION_ADMIN_INDEX_REGCLASS}`,
    );
    // The unique-index fault injection depends on two rows sharing this
    // organizationId; assert the fixture precondition before attempting DDL.
    const duplicateOrganizationInvitations = await pool.query(
      'SELECT COUNT(*)::integer AS count FROM auth.invitation WHERE "organizationId" = $1 AND "id" = ANY($2::text[])',
      [organizationId, invitationIds],
    );
    assert.equal(
      duplicateOrganizationInvitations.rows[0].count,
      2,
      "The failed UNIQUE INDEX CONCURRENTLY fixture requires two invitations in the same organization",
    );
    let invalidBuildError;
    try {
      // Duplicate organization IDs make this deliberately wrong unique index
      // fail during a real concurrent build, leaving PostgreSQL's invalid
      // catalog artifact for the apply script to recover.
      await pool.query(
        `CREATE UNIQUE INDEX CONCURRENTLY ${PENDING_INVITATION_ADMIN_INDEX_NAME} ON auth.invitation ("organizationId")`,
      );
    } catch (error) {
      invalidBuildError = error;
    }
    assert.equal(invalidBuildError?.code, "23505",
      "The invalid-index fixture must fail because the test rows share an organization");
    const invalidIndex = await pool.query(
      PENDING_INVITATION_ADMIN_INDEX_CATALOG_QUERY,
      [PENDING_INVITATION_ADMIN_INDEX_REGCLASS],
    );
    assert.equal(invalidIndex.rowCount, 1);
    assert.equal(invalidIndex.rows[0].indisvalid, false,
      "A failed concurrent build must leave an invalid index for the repair test");

    runOrganizationConstraintApply();
    let repairedIndex = await pool.query(
      PENDING_INVITATION_ADMIN_INDEX_CATALOG_QUERY,
      [PENDING_INVITATION_ADMIN_INDEX_REGCLASS],
    );
    assertValidPendingInvitationAdminIndex(repairedIndex);

    // Ask PostgreSQL to use a non-sequential plan so the assertion checks that
    // the real bounded pending-invitation query can use this ordered index.
    const explainClient = await pool.connect();
    try {
      await explainClient.query("BEGIN");
      await explainClient.query("SET LOCAL enable_seqscan = off");
      const plan = await explainClient.query(
        "EXPLAIN (COSTS OFF) " + buildPendingOrganizationInvitationQuery(false),
        [organizationId],
      );
      assert.match(
        plan.rows.map((row) => row["QUERY PLAN"]).join("\n"),
        new RegExp(PENDING_INVITATION_ADMIN_INDEX_NAME),
        "The bounded newest-first invitation query must be supported by its composite index",
      );
      await explainClient.query("ROLLBACK");
    } catch (error) {
      await explainClient.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      explainClient.release();
    }

    // A valid but mismatched index is not silently destroyed. Verify that the
    // apply command fails closed with a catalog-based definition mismatch.
    await pool.query(
      `DROP INDEX CONCURRENTLY IF EXISTS ${PENDING_INVITATION_ADMIN_INDEX_REGCLASS}`,
    );
    await pool.query(
      `CREATE INDEX ${PENDING_INVITATION_ADMIN_INDEX_NAME} ON auth.invitation (id)`,
    );
    assert.throws(
      () => runOrganizationConstraintApply(),
      (error) => {
        assert.equal(error.status, 1);
        assert.match(String(error.stderr), /column_names|columns must match|sort direction/);
        return true;
      },
      "A valid but unexpected index definition must be rejected",
    );

    await pool.query(
      `DROP INDEX CONCURRENTLY IF EXISTS ${PENDING_INVITATION_ADMIN_INDEX_REGCLASS}`,
    );
    runOrganizationConstraintApply();
    repairedIndex = await pool.query(
      PENDING_INVITATION_ADMIN_INDEX_CATALOG_QUERY,
      [PENDING_INVITATION_ADMIN_INDEX_REGCLASS],
    );
    assertValidPendingInvitationAdminIndex(repairedIndex);
  } finally {
    // Leave the shared disposable CI database with the required valid index
    // even when one of the injected-failure assertions itself fails.
    await pool.query(
      `DROP INDEX CONCURRENTLY IF EXISTS ${PENDING_INVITATION_ADMIN_INDEX_REGCLASS}`,
    ).catch(() => {});
    await pool.query(
      'DELETE FROM auth.invitation WHERE "id" = ANY($1::text[])',
      [invitationIds],
    );
    runOrganizationConstraintApply();
  }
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

  const invitationAdminIndex = await pool.query(
    PENDING_INVITATION_ADMIN_INDEX_CATALOG_QUERY,
    [PENDING_INVITATION_ADMIN_INDEX_REGCLASS],
  );
  assertValidPendingInvitationAdminIndex(invitationAdminIndex);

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

  await verifyPendingInvitationIndexRecovery(userId, firstOrganizationId);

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
  return { firstOrganizationId, secondOrganizationId };
}


async function organizationApiRequest(method, cookieHeader, body, origin = authOrigin.origin) {
  const headers = new Headers();
  if (origin) headers.set("origin", origin);
  if (cookieHeader) headers.set("cookie", cookieHeader);
  if (body !== undefined) headers.set("content-type", "application/json");
  return fetch(new URL("/api/organizations", baseUrl), {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function verifyOrganizationManagement(userId, cookieHeader, existingOrganizations) {
  const anonymousList = await organizationApiRequest("GET");
  assert.equal(anonymousList.status, 401, "Organization listing must require a session");

  const anonymousCreate = await organizationApiRequest("POST", undefined, {
    name: "Anonymous Organization",
    slug: "anonymous-organization",
  });
  assert.equal(anonymousCreate.status, 401, "Organization creation must require a session");

  const crossOriginCreate = await organizationApiRequest(
    "POST",
    cookieHeader,
    { name: "Cross Origin", slug: "cross-origin" },
    "https://untrusted.example.test",
  );
  assert.equal(crossOriginCreate.status, 403, "Organization creation must reject cross-origin requests");

  for (const invalidBody of [
    { name: "Invalid Slug", slug: "Invalid-Slug" },
    { name: "Missing Slug" },
    { name: "Forged Owner", slug: "forged-owner", userId: "attacker-user" },
    { name: "Forged Tenant", slug: "forged-tenant", organizationId: "attacker-org" },
  ]) {
    const invalidResponse = await organizationApiRequest(
      "POST",
      cookieHeader,
      invalidBody,
    );
    assert.equal(invalidResponse.status, 400, "Organization creation must reject invalid or caller-owned fields");
  }

  const userRow = await pool.query(
    'SELECT "emailVerified" FROM auth."user" WHERE "id" = $1',
    [userId],
  );
  assert.equal(userRow.rowCount, 1);
  assert.equal(
    userRow.rows[0].emailVerified,
    true,
    "Only a verified account may receive the authenticated session used for organization creation",
  );

  const slug = "created-" + randomUUID().slice(0, 12);
  const createResponse = await organizationApiRequest(
    "POST",
    cookieHeader,
    { name: "Created Organization", slug },
  );
  assert.equal(
    createResponse.status,
    201,
    `Trusted organization provisioning returned HTTP ${createResponse.status}`,
  );
  const created = await createResponse.json();
  assert.equal(typeof created.id, "string");
  assert.equal(created.name, "Created Organization");
  assert.equal(created.slug, slug);
  assert.equal("members" in created, false, "The route returns organization metadata only");

  const ownerMembership = await pool.query(
    'SELECT "role" FROM auth.member WHERE "organizationId" = $1 AND "userId" = $2',
    [created.id, userId],
  );
  assert.equal(ownerMembership.rowCount, 1, "Trusted creation must create one canonical membership");
  assert.equal(ownerMembership.rows[0].role, "owner", "The creator must become the initial owner");

  const duplicateResponse = await organizationApiRequest(
    "POST",
    cookieHeader,
    { name: "Duplicate Organization", slug },
  );
  assert.equal(duplicateResponse.status, 409, "A duplicate organization slug must return a conflict");

  const listResponse = await organizationApiRequest("GET", cookieHeader);
  assert.equal(listResponse.status, 200);
  const listed = await listResponse.json();
  assert.ok(Array.isArray(listed));
  const listedIds = listed.map((organization) => organization.id);
  assert.ok(listedIds.includes(existingOrganizations.firstOrganizationId));
  assert.ok(listedIds.includes(existingOrganizations.secondOrganizationId));
  assert.ok(listedIds.includes(created.id));
  assert.equal(listed.some((organization) => "members" in organization || "invitations" in organization), false);

  const anonymousPage = await fetch(new URL("/organizations", baseUrl), {
    redirect: "manual",
  });
  assert.ok([302, 303, 307, 308].includes(anonymousPage.status));
  assert.match(anonymousPage.headers.get("location") ?? "", /^\/sign-in/);

  const page = await fetch(new URL("/organizations", baseUrl), {
    headers: { cookie: cookieHeader },
    redirect: "manual",
  });
  assert.equal(page.status, 200);
  const pageHtml = await page.text();
  assert.ok(pageHtml.includes("Your organizations"));
  assert.ok(pageHtml.includes("Created Organization"));
  assert.ok(pageHtml.includes(slug));
  assert.ok(pageHtml.includes("Create an organization"));
  assert.ok(pageHtml.includes("Use organization"));

  const activateCreated = await authFetch("organization/set-active", {
    method: "POST",
    headers: {
      cookie: cookieHeader,
      "content-type": "application/json",
    },
    body: JSON.stringify({ organizationId: created.id }),
  });
  assert.equal(activateCreated.status, 200, "The organization switcher must use Better Auth's membership-checked endpoint");
  const activeSession = await readJson(
    await authFetch("get-session", { headers: { cookie: cookieHeader } }),
    "Session after switching organizations",
  );
  assert.equal(activeSession.session?.activeOrganizationId, created.id);

  const activePage = await fetch(new URL("/organizations", baseUrl), {
    headers: { cookie: cookieHeader },
    redirect: "manual",
  });
  assert.equal(activePage.status, 200);
  const activePageHtml = await activePage.text();
  assert.ok(activePageHtml.includes("Active"));

  const switchBack = await authFetch("organization/set-active", {
    method: "POST",
    headers: {
      cookie: cookieHeader,
      "content-type": "application/json",
    },
    body: JSON.stringify({ organizationId: existingOrganizations.firstOrganizationId }),
  });
  assert.equal(switchBack.status, 200);
  const restoredSession = await readJson(
    await authFetch("get-session", { headers: { cookie: cookieHeader } }),
    "Session after switching back",
  );
  assert.equal(
    restoredSession.session?.activeOrganizationId,
    existingOrganizations.firstOrganizationId,
  );

  return { createdOrganizationId: created.id };
}

async function signInWithCookie(emailAddress, accountPassword, label) {
  const response = await authFetch("sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: emailAddress, password: accountPassword, rememberMe: true }),
  });
  await readJson(response, label);
  const setCookies = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie") ?? ""];
  const cookieHeader = setCookies
    .map((value) => value.split(";", 1)[0])
    .filter((value) => value.length > 0)
    .join("; ");
  assert.match(cookieHeader, /(?:__Secure-)?better-auth\.session_token=/, label + " did not issue a Better Auth session cookie");
  return cookieHeader;
}

async function registerAccount(emailAddress, accountPassword, label) {
  const response = await authFetch("sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "Invitation Test Account",
      email: emailAddress,
      password: accountPassword,
    }),
  });
  await readJson(response, label);
}

async function postInvitationAction(path, cookieHeader, body) {
  return authFetch(path, {
    method: "POST",
    headers: {
      cookie: cookieHeader,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

async function resendInvitationAction(cookieHeader, invitationId, { includeOrigin = true, includeCookie = true } = {}) {
  const headers = new Headers({ "content-type": "application/json" });
  if (includeCookie && cookieHeader) headers.set("cookie", cookieHeader);
  if (includeOrigin) headers.set("origin", authOrigin.origin);
  return fetch(new URL("/api/organizations/invitations/resend", baseUrl), {
    method: "POST",
    headers,
    body: JSON.stringify({ invitationId }),
  });
}


async function verifyInvitationLifecycle(ownerUserId, ownerCookie, organizations) {
  const organizationId = organizations.firstOrganizationId;
  const memberOnlyOrganizationId = organizations.secondOrganizationId;
  const invitedEmail = "invited-" + randomUUID() + "@example.test";

  const createdResponse = await postInvitationAction(
    "organization/invite-member",
    ownerCookie,
    { email: invitedEmail, role: "member", organizationId },
  );
  const invitation = await readJson(createdResponse, "Create organization invitation");
  assert.equal(typeof invitation.id, "string");
  assert.equal(invitation.email, invitedEmail);
  assert.equal(invitation.role, "member");
  assert.equal(invitation.organizationId, organizationId);
  assert.equal(invitation.inviterId, ownerUserId);
  assert.equal(invitation.status, "pending");

  const invitationBeforeResend = await pool.query(
    'SELECT "expiresAt" FROM auth.invitation WHERE "id" = $1',
    [invitation.id],
  );
  assert.equal(invitationBeforeResend.rowCount, 1);

  await verifyOrganizationInvitationResendStore({
    databaseUrl,
    pool,
    organizationId,
    ownerUserId,
    createInvitation: async (emailAddress) => {
      const response = await postInvitationAction(
        "organization/invite-member",
        ownerCookie,
        { email: emailAddress, role: "member", organizationId },
      );
      const created = await readJson(response, "Create durable resend-store fixture invitation");
      return created.id;
    },
  });

  const crossOrganizationInvitationId = randomUUID();
  const crossOrganizationExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await pool.query(
    `INSERT INTO auth.invitation
      ("id", "email", "role", "organizationId", "inviterId", "status", "createdAt", "expiresAt")
     VALUES ($1, $2, $3, $4, $5, $6, NOW(), $7)`,
    [
      crossOrganizationInvitationId,
      "cross-tenant-" + randomUUID() + "@example.test",
      "member",
      memberOnlyOrganizationId,
      ownerUserId,
      "pending",
      crossOrganizationExpiry,
    ],
  );
  const crossTenantResend = await resendInvitationAction(ownerCookie, crossOrganizationInvitationId);
  assert.equal(crossTenantResend.status, 404, "An owner must not resend an invitation belonging to another organization");
  const crossTenantAfterAttempt = await pool.query(
    'SELECT "status", "expiresAt" FROM auth.invitation WHERE "id" = $1',
    [crossOrganizationInvitationId],
  );
  assert.equal(crossTenantAfterAttempt.rows[0].status, "pending");
  assert.equal(
    new Date(crossTenantAfterAttempt.rows[0].expiresAt).getTime(),
    crossOrganizationExpiry.getTime(),
  );
  await pool.query('DELETE FROM auth.invitation WHERE "id" = $1', [crossOrganizationInvitationId]);

  const wrongContentType = await fetch(
    new URL("/api/organizations/invitations/resend", baseUrl),
    {
      method: "POST",
      headers: {
        origin: authOrigin.origin,
        cookie: ownerCookie,
        "content-type": "text/plain",
      },
      body: JSON.stringify({ invitationId: invitation.id }),
    },
  );
  assert.equal(wrongContentType.status, 415, "Resend route must require application/json");

  const malformedJson = await fetch(
    new URL("/api/organizations/invitations/resend", baseUrl),
    {
      method: "POST",
      headers: {
        origin: authOrigin.origin,
        cookie: ownerCookie,
        "content-type": "application/json",
      },
      body: "{",
    },
  );
  assert.equal(malformedJson.status, 400, "Malformed JSON must be rejected");

  const nonObjectBody = await fetch(
    new URL("/api/organizations/invitations/resend", baseUrl),
    {
      method: "POST",
      headers: {
        origin: authOrigin.origin,
        cookie: ownerCookie,
        "content-type": "application/json",
      },
      body: JSON.stringify([invitation.id]),
    },
  );
  assert.equal(nonObjectBody.status, 400, "Resend must reject non-object JSON bodies");

  const paddedInvitationId = await fetch(
    new URL("/api/organizations/invitations/resend", baseUrl),
    {
      method: "POST",
      headers: {
        origin: authOrigin.origin,
        cookie: ownerCookie,
        "content-type": "application/json",
      },
      body: JSON.stringify({ invitationId: " " + invitation.id }),
    },
  );
  assert.equal(paddedInvitationId.status, 400, "Resend must reject whitespace-padded invitation identifiers");

  const stalledBodyStatus = await postWithStalledBody(
    new URL("/api/organizations/invitations/resend", baseUrl),
    {
      origin: authOrigin.origin,
      cookie: ownerCookie,
      "content-type": "application/json",
    },
  );
  assert.equal(stalledBodyStatus, 408, "A stalled resend body must hit the bounded read deadline");
  const afterStalledBody = await resendInvitationAction(
    ownerCookie,
    "not-found-after-stalled-body-" + randomUUID(),
  );
  assert.equal(
    afterStalledBody.status,
    404,
    "A normal request after a stalled body must remain healthy",
  );

  // Hold the invitation row so the resend request waits in FOR UPDATE. Revoke
  // invitation:create during that wait and verify the post-lock permission
  // check denies delivery before any provider attempt or expiry mutation.
  const permissionRaceBefore = await pool.query(
    'SELECT "status", "expiresAt" FROM auth.invitation WHERE "id" = $1',
    [invitation.id],
  );
  const permissionRaceLockClient = await pool.connect();
  let permissionRaceTransactionOpen = false;
  let permissionRaceMembershipDowngraded = false;
  let permissionRaceResponse;
  try {
    await permissionRaceLockClient.query("BEGIN");
    permissionRaceTransactionOpen = true;
    await permissionRaceLockClient.query(
      'SELECT "id" FROM auth.invitation WHERE "id" = $1 FOR UPDATE',
      [invitation.id],
    );

    const resendWaitingForInvitationLock = resendInvitationAction(
      ownerCookie,
      invitation.id,
    );
    let lockWaitObserved = false;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const waiting = await pool.query(
        `SELECT COUNT(*)::integer AS count
         FROM pg_stat_activity
         WHERE datname = current_database()
           AND wait_event_type = 'Lock'
           AND query ILIKE '%FROM auth.invitation%'
           AND query ILIKE '%FOR UPDATE%'`,
      );
      if (waiting.rows[0].count > 0) {
        lockWaitObserved = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.equal(
      lockWaitObserved,
      true,
      "The resend request must reach the invitation row lock before permissions are revoked",
    );

    await pool.query(
      'UPDATE auth.member SET "role" = $1 WHERE "organizationId" = $2 AND "userId" = $3',
      ["member", organizationId, ownerUserId],
    );
    permissionRaceMembershipDowngraded = true;
    await permissionRaceLockClient.query("COMMIT");
    permissionRaceTransactionOpen = false;
    permissionRaceResponse = await resendWaitingForInvitationLock;
  } finally {
    if (permissionRaceTransactionOpen) {
      await permissionRaceLockClient.query("ROLLBACK").catch(() => undefined);
    }
    permissionRaceLockClient.release();
    if (permissionRaceMembershipDowngraded) {
      await pool.query(
        'UPDATE auth.member SET "role" = $1 WHERE "organizationId" = $2 AND "userId" = $3',
        ["owner", organizationId, ownerUserId],
      );
    }
  }
  assert.equal(
    permissionRaceResponse.status,
    403,
    "A permission revoked while waiting for the invitation lock must deny resend",
  );
  const permissionRaceAfter = await pool.query(
    'SELECT "status", "expiresAt" FROM auth.invitation WHERE "id" = $1',
    [invitation.id],
  );
  assert.equal(permissionRaceAfter.rows[0].status, permissionRaceBefore.rows[0].status);
  assert.equal(
    new Date(permissionRaceAfter.rows[0].expiresAt).getTime(),
    new Date(permissionRaceBefore.rows[0].expiresAt).getTime(),
    "A resend denied after lock-time permission revocation must not change expiry",
  );

  const extraFields = await fetch(
    new URL("/api/organizations/invitations/resend", baseUrl),
    {
      method: "POST",
      headers: {
        origin: authOrigin.origin,
        cookie: ownerCookie,
        "content-type": "application/json",
      },
      body: JSON.stringify({ invitationId: invitation.id, organizationId }),
    },
  );
  assert.equal(extraFields.status, 400, "Resend must reject browser-supplied tenant selectors");

  const oversizedBody = JSON.stringify({ invitationId: "x".repeat(1_100) });
  const oversizedResend = await fetch(
    new URL("/api/organizations/invitations/resend", baseUrl),
    {
      method: "POST",
      headers: {
        origin: authOrigin.origin,
        cookie: ownerCookie,
        "content-type": "application/json",
      },
      body: oversizedBody,
    },
  );
  assert.equal(oversizedResend.status, 413, "Resend route must reject bodies larger than 1 KiB");

  const missingOriginResend = await resendInvitationAction(ownerCookie, invitation.id, {
    includeOrigin: false,
  });
  assert.equal(missingOriginResend.status, 403, "Invitation resend must reject cross-origin mutations");
  const anonymousResend = await resendInvitationAction(null, invitation.id);
  assert.equal(anonymousResend.status, 401, "Invitation resend must require a signed-in session");

  const generationBeforeFirstResend = await pool.query(
    `SELECT date_bin(
      INTERVAL '1 hour',
      clock_timestamp(),
      TIMESTAMPTZ '2000-01-01 00:00:00+00'
    ) AS "generationAt"`,
  );
  const firstResend = await resendInvitationAction(ownerCookie, invitation.id);
  assert.equal(firstResend.status, 200, "An owner can resend an active pending invitation");
  const firstResendData = await firstResend.json();
  assert.equal(firstResendData.resent, true);
  assert.equal(typeof firstResendData.expiresAt, "string");
  const firstResendExpiry = new Date(firstResendData.expiresAt);
  assert.equal(Number.isNaN(firstResendExpiry.getTime()), false);
  assert.ok(
    firstResendExpiry.getTime() >= new Date(invitationBeforeResend.rows[0].expiresAt).getTime(),
    "Resend must not shorten the existing invitation expiry",
  );
  assert.ok(
    firstResendExpiry.getTime() <= Date.now() + 7 * 24 * 60 * 60 * 1000 + 60 * 60 * 1000 + 60_000,
    "Resend must keep expiry within the seven-day window and one-hour bucket allowance",
  );

  const generationAfterFirstResend = await pool.query(
    `SELECT date_bin(
      INTERVAL '1 hour',
      clock_timestamp(),
      TIMESTAMPTZ '2000-01-01 00:00:00+00'
    ) AS "generationAt"`,
  );
  // Only compare duplicate behavior if PostgreSQL confirms the first request
  // began and completed in the same database-clock bucket.
  if (
    generationBeforeFirstResend.rows[0].generationAt.getTime() ===
    generationAfterFirstResend.rows[0].generationAt.getTime()
  ) {
    const repeatedResend = await resendInvitationAction(ownerCookie, invitation.id);
    assert.equal(repeatedResend.status, 200);
    const repeatedResendData = await repeatedResend.json();
    assert.equal(repeatedResendData.resent, false);
    assert.equal(
      repeatedResendData.expiresAt,
      firstResendData.expiresAt,
      "Requests in one hourly bucket must reuse the same expiry/idempotency generation",
    );
  }
  const pendingAfterResend = await pool.query(
    'SELECT "status", "expiresAt" FROM auth.invitation WHERE "id" = $1',
    [invitation.id],
  );
  assert.equal(pendingAfterResend.rows[0].status, "pending");
  assert.equal(
    new Date(pendingAfterResend.rows[0].expiresAt).toISOString(),
    firstResendData.expiresAt,
  );

  // A prior expiry that exceeds the hourly bucket must not suppress the first
  // explicit resend; an in-process generation receipt suppresses its duplicate.
  const longExpiryEmail = "long-expiry-" + randomUUID() + "@example.test";
  const longExpiryCreate = await postInvitationAction(
    "organization/invite-member",
    ownerCookie,
    { email: longExpiryEmail, role: "member", organizationId },
  );
  const longExpiryInvitation = await readJson(longExpiryCreate, "Create long-expiry invitation");
  const longExpiry = new Date(Date.now() + 14 * 24 * 60 * 60 * 1_000);
  await pool.query(
    'UPDATE auth.invitation SET "expiresAt" = $2 WHERE "id" = $1',
    [longExpiryInvitation.id, longExpiry],
  );
  const longExpiryResend = await resendInvitationAction(ownerCookie, longExpiryInvitation.id);
  assert.equal(longExpiryResend.status, 200);
  const longExpiryData = await longExpiryResend.json();
  assert.equal(longExpiryData.resent, true, "A long pre-existing expiry must not suppress the first resend");
  assert.equal(new Date(longExpiryData.expiresAt).getTime(), longExpiry.getTime());
  const longExpiryRepeat = await resendInvitationAction(ownerCookie, longExpiryInvitation.id);
  assert.equal(longExpiryRepeat.status, 200);
  const longExpiryRepeatData = await longExpiryRepeat.json();
  assert.equal(longExpiryRepeatData.resent, false);
  assert.equal(longExpiryRepeatData.expiresAt, longExpiryData.expiresAt);

  // Concurrent requests contend on the durable outbox lease. The first
  // request sends; the other either observes its completed receipt (200) or
  // receives a bounded retry response (503) while the provider lease is active.
  const concurrentEmail = "concurrent-resend-" + randomUUID() + "@example.test";
  const concurrentCreate = await postInvitationAction(
    "organization/invite-member",
    ownerCookie,
    { email: concurrentEmail, role: "member", organizationId },
  );
  const concurrentInvitation = await readJson(concurrentCreate, "Create concurrent-resend invitation");
  const concurrentResends = await Promise.all([
    resendInvitationAction(ownerCookie, concurrentInvitation.id),
    resendInvitationAction(ownerCookie, concurrentInvitation.id),
  ]);
  const concurrentStatuses = concurrentResends
    .map((response) => response.status)
    .sort((left, right) => left - right);
  assert.ok(
    JSON.stringify(concurrentStatuses) === JSON.stringify([200, 200]) ||
      JSON.stringify(concurrentStatuses) === JSON.stringify([200, 503]),
    "Concurrent resend must complete with an idempotent receipt or bounded active-lease response",
  );

  const successfulConcurrentResponses = concurrentResends.filter((response) => response.status === 200);
  const busyConcurrentResponses = concurrentResends.filter((response) => response.status === 503);
  assert.ok(successfulConcurrentResponses.length >= 1,
    "At least one concurrent resend must complete successfully");
  assert.equal(
    successfulConcurrentResponses.length + busyConcurrentResponses.length,
    concurrentResends.length,
    "Every concurrent resend response must be classified as success or bounded-lease busy",
  );
  assert.ok(busyConcurrentResponses.length <= 1);

  const successfulConcurrentPayloads = await Promise.all(
    successfulConcurrentResponses.map((response) => response.json()),
  );
  assert.equal(
    successfulConcurrentPayloads.filter((payload) => payload.resent).length,
    1,
    "Concurrent resend attempts must accept at most one provider send",
  );
  const firstAcceptedPayload = successfulConcurrentPayloads.find((payload) => payload.resent);
  assert.ok(firstAcceptedPayload, "One concurrent request must complete the provider send");

  let duplicateConcurrentPayload = successfulConcurrentPayloads.find((payload) => !payload.resent);
  if (busyConcurrentResponses.length === 1) {
    const retryAfter = Number(busyConcurrentResponses[0].headers.get("retry-after"));
    assert.ok(
      Number.isInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 60,
      "An active outbox lease must return a bounded Retry-After value",
    );
    const duplicateRetry = await resendInvitationAction(ownerCookie, concurrentInvitation.id);
    assert.equal(duplicateRetry.status, 200, "Retry after the active lease completes must return its receipt");
    duplicateConcurrentPayload = await duplicateRetry.json();
    assert.equal(duplicateConcurrentPayload.resent, false);
  }

  assert.ok(duplicateConcurrentPayload, "The duplicate resend must return or obtain an idempotent receipt");
  assert.equal(duplicateConcurrentPayload.resent, false);
  assert.equal(
    duplicateConcurrentPayload.expiresAt,
    firstAcceptedPayload.expiresAt,
    "Concurrent resend attempts must converge on the same stored expiry",
  );

  // Force the first resend expiry COMMIT to fail after the stub sender accepts.
  // The subsequent reconciliation transaction should succeed exactly once.
  const commitRecoveryCreate = await postInvitationAction(
    "organization/invite-member",
    ownerCookie,
    {
      email: "commit-recovery-" + randomUUID() + "@example.test",
      role: "member",
      organizationId,
    },
  );
  const commitRecoveryInvitation = await readJson(
    commitRecoveryCreate,
    "Create invitation for resend commit recovery",
  );
  await pool.query("CREATE SEQUENCE public.invitation_resend_commit_recovery_seq");
  await pool.query(`
    CREATE OR REPLACE FUNCTION public.fail_first_invitation_resend_commit()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $resend_commit$
    BEGIN
      IF NEW."expiresAt" IS DISTINCT FROM OLD."expiresAt"
         AND nextval('public.invitation_resend_commit_recovery_seq') = 1 THEN
        RAISE EXCEPTION 'forced first resend commit failure';
      END IF;
      RETURN NEW;
    END;
    $resend_commit$;
  `);
  await pool.query(`
    CREATE CONSTRAINT TRIGGER invitation_resend_commit_recovery_fault
    AFTER UPDATE ON auth.invitation
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW
    EXECUTE FUNCTION public.fail_first_invitation_resend_commit()
  `);
  let recoveredResend;
  try {
    recoveredResend = await resendInvitationAction(
      ownerCookie,
      commitRecoveryInvitation.id,
    );
  } finally {
    await pool.query(
      "DROP TRIGGER IF EXISTS invitation_resend_commit_recovery_fault ON auth.invitation",
    );
    await pool.query(
      "DROP FUNCTION IF EXISTS public.fail_first_invitation_resend_commit()",
    );
    await pool.query(
      "DROP SEQUENCE IF EXISTS public.invitation_resend_commit_recovery_seq",
    );
  }
  assert.equal(
    recoveredResend.status,
    200,
    "A provider-accepted resend with a failed first COMMIT must reconcile expiry",
  );
  const recoveredResendData = await recoveredResend.json();
  assert.equal(recoveredResendData.resent, true);
  const recoveredInvitationRow = await pool.query(
    'SELECT "status", "expiresAt" FROM auth.invitation WHERE "id" = $1',
    [commitRecoveryInvitation.id],
  );
  assert.equal(recoveredInvitationRow.rows[0].status, "pending");
  assert.equal(
    new Date(recoveredInvitationRow.rows[0].expiresAt).toISOString(),
    recoveredResendData.expiresAt,
    "The recovery transaction must persist the provider-accepted expiry",
  );
  const retryAfterRecovery = await resendInvitationAction(
    ownerCookie,
    commitRecoveryInvitation.id,
  );
  assert.equal(retryAfterRecovery.status, 200);
  const retryAfterRecoveryData = await retryAfterRecovery.json();
  assert.equal(
    retryAfterRecoveryData.resent,
    false,
    "A same-hour retry after reconciliation must reuse its accepted receipt",
  );
  assert.equal(retryAfterRecoveryData.expiresAt, recoveredResendData.expiresAt);

  // Fail both the initial provider-accepted transaction commit and the one
  // reconciliation commit. The service must return an explicit ambiguous
  // delivery result without persisting expiry, then deduplicate a retry.
  const unreconciledCreate = await postInvitationAction(
    "organization/invite-member",
    ownerCookie,
    {
      email: "unreconciled-" + randomUUID() + "@example.test",
      role: "member",
      organizationId,
    },
  );
  const unreconciledInvitation = await readJson(
    unreconciledCreate,
    "Create invitation for failed resend reconciliation",
  );
  const unreconciledBefore = await pool.query(
    'SELECT "status", "expiresAt" FROM auth.invitation WHERE "id" = $1',
    [unreconciledInvitation.id],
  );
  await pool.query("CREATE SEQUENCE public.invitation_resend_unreconciled_seq");
  await pool.query(`
    CREATE OR REPLACE FUNCTION public.fail_resend_reconciliation_commits()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $resend_unreconciled$
    BEGIN
      IF NEW."expiresAt" IS DISTINCT FROM OLD."expiresAt"
         AND nextval('public.invitation_resend_unreconciled_seq') <= 2 THEN
        RAISE EXCEPTION 'forced resend expiry commit failure';
      END IF;
      RETURN NEW;
    END;
    $resend_unreconciled$;
  `);
  await pool.query(`
    CREATE CONSTRAINT TRIGGER invitation_resend_unreconciled_fault
    AFTER UPDATE ON auth.invitation
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW
    EXECUTE FUNCTION public.fail_resend_reconciliation_commits()
  `);
  let unreconciledResponse;
  try {
    unreconciledResponse = await resendInvitationAction(
      ownerCookie,
      unreconciledInvitation.id,
    );
  } finally {
    await pool.query(
      "DROP TRIGGER IF EXISTS invitation_resend_unreconciled_fault ON auth.invitation",
    );
    await pool.query(
      "DROP FUNCTION IF EXISTS public.fail_resend_reconciliation_commits()",
    );
    await pool.query(
      "DROP SEQUENCE IF EXISTS public.invitation_resend_unreconciled_seq",
    );
  }
  assert.equal(
    unreconciledResponse.status,
    503,
    "Two expiry commit failures after provider acceptance must return 503",
  );
  const unreconciledPayload = await unreconciledResponse.json();
  assert.match(unreconciledPayload.message, /provider accepted the resend/i);
  const unreconciledAfter = await pool.query(
    'SELECT "status", "expiresAt" FROM auth.invitation WHERE "id" = $1',
    [unreconciledInvitation.id],
  );
  assert.equal(unreconciledAfter.rows[0].status, "pending");
  assert.equal(
    new Date(unreconciledAfter.rows[0].expiresAt).getTime(),
    new Date(unreconciledBefore.rows[0].expiresAt).getTime(),
    "Failed reconciliation must not change the persisted expiry",
  );
  const retryUnreconciled = await resendInvitationAction(
    ownerCookie,
    unreconciledInvitation.id,
  );
  assert.equal(retryUnreconciled.status, 200);
  const retryUnreconciledPayload = await retryUnreconciled.json();
  assert.equal(
    retryUnreconciledPayload.resent,
    false,
    "A same-hour retry must reuse the receipt from the accepted but unpersisted send",
  );
  assert.ok(
    new Date(retryUnreconciledPayload.expiresAt).getTime() >=
      new Date(unreconciledBefore.rows[0].expiresAt).getTime(),
  );
  const retryUnreconciledPersisted = await pool.query(
    'SELECT "expiresAt" FROM auth.invitation WHERE "id" = $1',
    [unreconciledInvitation.id],
  );
  assert.equal(retryUnreconciledPersisted.rowCount, 1);
  assert.equal(
    new Date(retryUnreconciledPersisted.rows[0].expiresAt).getTime(),
    new Date(retryUnreconciledPayload.expiresAt).getTime(),
    "A successful same-hour retry must persist the expiry before returning it to the client",
  );

  const invitationListResponse = await authFetch(
    "organization/list-invitations?organizationId=" + encodeURIComponent(organizationId),
    { headers: { cookie: ownerCookie } },
  );
  const listedInvitations = await readJson(invitationListResponse, "List organization invitations");
  assert.ok(Array.isArray(listedInvitations));
  assert.ok(
    listedInvitations.some((listed) => listed.id === invitation.id && listed.email === invitedEmail),
    "An organization owner must see its pending invitation",
  );

  const ownerOrganizationsPage = await fetch(new URL("/organizations", baseUrl), {
    headers: { cookie: ownerCookie },
    redirect: "manual",
  });
  assert.equal(ownerOrganizationsPage.status, 200);
  const ownerOrganizationsHtml = await ownerOrganizationsPage.text();
  assert.ok(ownerOrganizationsHtml.includes("Pending invitations"));
  assert.ok(ownerOrganizationsHtml.includes(invitedEmail));
  assert.ok(ownerOrganizationsHtml.includes("Cancel invitation"));
  assert.ok(ownerOrganizationsHtml.includes("Resend invitation"));

  const memberInvitationList = await authFetch(
    "organization/list-invitations?organizationId=" + encodeURIComponent(memberOnlyOrganizationId),
    { headers: { cookie: ownerCookie } },
  );
  assert.equal(
    memberInvitationList.status,
    403,
    "A member must not list invitations for an organization where they lack invitation-create permission",
  );

  const switchToMemberOrganization = await authFetch("organization/set-active", {
    method: "POST",
    headers: {
      cookie: ownerCookie,
      "content-type": "application/json",
    },
    body: JSON.stringify({ organizationId: memberOnlyOrganizationId }),
  });
  assert.equal(switchToMemberOrganization.status, 200);
  try {
    const memberOrganizationsPage = await fetch(new URL("/organizations", baseUrl), {
      headers: { cookie: ownerCookie },
      redirect: "manual",
    });
    assert.equal(memberOrganizationsPage.status, 200);
    const memberOrganizationsHtml = await memberOrganizationsPage.text();
    assert.equal(memberOrganizationsHtml.includes("Pending invitations"), false);
    assert.equal(memberOrganizationsHtml.includes(invitedEmail), false);
    const memberResend = await resendInvitationAction(ownerCookie, invitation.id);
    assert.equal(memberResend.status, 403, "A member without invitation:create must not resend a known invitation ID");
  } finally {
    const restoreOwnerOrganization = await authFetch("organization/set-active", {
      method: "POST",
      headers: {
        cookie: ownerCookie,
        "content-type": "application/json",
      },
      body: JSON.stringify({ organizationId }),
    });
    assert.equal(restoreOwnerOrganization.status, 200);
  }

  const persistedInvitation = await pool.query(
    'SELECT "id", "email", "role", "organizationId", "inviterId", "status", "expiresAt" FROM auth.invitation WHERE "id" = $1',
    [invitation.id],
  );
  assert.equal(persistedInvitation.rowCount, 1);
  assert.equal(persistedInvitation.rows[0].status, "pending");
  assert.equal(persistedInvitation.rows[0].email, invitedEmail);
  assert.equal(persistedInvitation.rows[0].role, "member");
  const expiryDelta = new Date(persistedInvitation.rows[0].expiresAt).getTime() - Date.now();
  assert.ok(expiryDelta > 6 * 24 * 60 * 60 * 1000, "Invitation expires earlier than the configured seven-day window");
  assert.ok(expiryDelta <= 7 * 24 * 60 * 60 * 1000 + 60 * 60 * 1000 + 60_000, "Invitation expires later than the seven-day window and resend idempotency allowance");

  const duplicateResponse = await postInvitationAction(
    "organization/invite-member",
    ownerCookie,
    { email: invitedEmail, role: "member", organizationId },
  );
  assert.equal(duplicateResponse.status, 400, "A duplicate pending invitation must be rejected");

  const builtInResendResponse = await postInvitationAction(
    "organization/invite-member",
    ownerCookie,
    { email: invitedEmail, role: "member", organizationId, resend: true },
  );
  assert.equal(
    builtInResendResponse.status,
    400,
    "Better Auth's built-in resend:true branch must remain blocked; ORG-010 uses the guarded route",
  );
  const afterResendAttempt = await pool.query(
    'SELECT "status" FROM auth.invitation WHERE "id" = $1',
    [invitation.id],
  );
  assert.equal(afterResendAttempt.rows[0].status, "pending");

  for (const unsupportedRole of ["admin", "owner"]) {
    const elevatedRoleResponse = await postInvitationAction(
      "organization/invite-member",
      ownerCookie,
      {
        email: "elevated-" + unsupportedRole + "-" + randomUUID() + "@example.test",
        role: unsupportedRole,
        organizationId,
      },
    );
    assert.equal(
      elevatedRoleResponse.status,
      403,
      "Only the least-privileged member role may be invited in this chunk",
    );
  }

  const memberCannotInvite = await postInvitationAction(
    "organization/invite-member",
    ownerCookie,
    {
      email: "cross-organization-" + randomUUID() + "@example.test",
      role: "member",
      organizationId: memberOnlyOrganizationId,
    },
  );
  assert.equal(
    memberCannotInvite.status,
    403,
    "A member in one organization must not invite users there, even when owner elsewhere",
  );

  const canceledEmail = "canceled-" + randomUUID() + "@example.test";
  const canceledResponse = await postInvitationAction(
    "organization/invite-member",
    ownerCookie,
    { email: canceledEmail, role: "member", organizationId },
  );
  const canceledInvitation = await readJson(canceledResponse, "Create invitation to cancel");
  const cancelResponse = await postInvitationAction(
    "organization/cancel-invitation",
    ownerCookie,
    { invitationId: canceledInvitation.id },
  );
  await readJson(cancelResponse, "Cancel organization invitation");
  const canceledRow = await pool.query(
    'SELECT "status" FROM auth.invitation WHERE "id" = $1',
    [canceledInvitation.id],
  );
  assert.equal(canceledRow.rows[0].status, "canceled");
  const canceledResend = await resendInvitationAction(ownerCookie, canceledInvitation.id);
  assert.equal(canceledResend.status, 409, "Canceled invitations must not be resent");

  const recipientEmail = "recipient-" + randomUUID() + "@example.test";
  const acceptInvitationResponse = await postInvitationAction(
    "organization/invite-member",
    ownerCookie,
    { email: recipientEmail, role: "member", organizationId },
  );
  const acceptanceInvitation = await readJson(acceptInvitationResponse, "Create invitation for acceptance");

  const wrongRecipientResponse = await postInvitationAction(
    "organization/accept-invitation",
    ownerCookie,
    { invitationId: acceptanceInvitation.id },
  );
  assert.equal(
    wrongRecipientResponse.status,
    403,
    "An invitation must not be accepted by an account with a different email address",
  );

  const recipientPassword = "ci-only-invited-account-password-006";
  await registerAccount(recipientEmail, recipientPassword, "Register invited recipient");
  const recipientUser = await pool.query(
    'SELECT "id", "emailVerified" FROM auth."user" WHERE "email" = $1',
    [recipientEmail],
  );
  assert.equal(recipientUser.rowCount, 1);
  assert.equal(recipientUser.rows[0].emailVerified, false);

  const blockedRecipientSignIn = await authFetch("sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: recipientEmail, password: recipientPassword, rememberMe: true }),
  });
  assert.equal(blockedRecipientSignIn.status, 403, "Unverified invitees must not obtain a session");
  const blockedPayload = await blockedRecipientSignIn.json();
  assert.equal(blockedPayload.code, "EMAIL_NOT_VERIFIED");
  assert.equal(
    (blockedRecipientSignIn.headers.get("set-cookie") ?? "").includes("session_token"),
    false,
    "Unverified sign-in must not issue a session cookie",
  );

  const verificationCallback = "/accept-invitation?invitationId=" + encodeURIComponent(acceptanceInvitation.id);
  const verificationDestination = await verifyAccountEmail({
    baseUrl,
    email: recipientEmail,
    userId: recipientUser.rows[0].id,
    secret: process.env.BETTER_AUTH_SECRET,
    callbackURL: verificationCallback,
  });
  assert.equal(verificationDestination.pathname, "/accept-invitation");
  assert.equal(verificationDestination.searchParams.get("invitationId"), acceptanceInvitation.id);

  const verifiedRecipient = await pool.query(
    'SELECT "emailVerified" FROM auth."user" WHERE "id" = $1',
    [recipientUser.rows[0].id],
  );
  assert.equal(verifiedRecipient.rows[0].emailVerified, true, "Verification callback did not update the canonical user");
  const verifiedRecipientCookie = await signInWithCookie(
    recipientEmail,
    recipientPassword,
    "Sign in after email verification",
  );
  const verifiedPageResponse = await fetch(
    new URL("/accept-invitation?invitationId=" + encodeURIComponent(acceptanceInvitation.id), baseUrl),
    { headers: { cookie: verifiedRecipientCookie }, redirect: "manual" },
  );
  assert.equal(verifiedPageResponse.status, 200);
  const verifiedPageHtml = await verifiedPageResponse.text();
  assert.ok(verifiedPageHtml.includes("Accept invitation"));
  assert.equal(verifiedPageHtml.includes("Send verification email"), false);

  const acceptedResponse = await postInvitationAction(
    "organization/accept-invitation",
    verifiedRecipientCookie,
    { invitationId: acceptanceInvitation.id },
  );
  const acceptedData = await readJson(acceptedResponse, "Accept organization invitation");
  assert.equal(acceptedData.invitation.status, "accepted");
  assert.equal(acceptedData.member.role, "member");

  const acceptedUser = await pool.query(
    'SELECT "id" FROM auth."user" WHERE "email" = $1',
    [recipientEmail],
  );
  assert.equal(acceptedUser.rowCount, 1);
  const acceptedMembership = await pool.query(
    'SELECT "organizationId", "userId", "role" FROM auth.member WHERE "organizationId" = $1 AND "userId" = $2',
    [organizationId, acceptedUser.rows[0].id],
  );
  assert.equal(acceptedMembership.rowCount, 1, "Accepting an invitation did not create exactly one canonical membership");
  assert.equal(acceptedMembership.rows[0].role, "member");

  const activateRecipientMemberOrganization = await authFetch("organization/set-active", {
    method: "POST",
    headers: {
      cookie: verifiedRecipientCookie,
      "content-type": "application/json",
    },
    body: JSON.stringify({ organizationId }),
  });
  assert.equal(activateRecipientMemberOrganization.status, 200);
  const actualMemberResend = await resendInvitationAction(verifiedRecipientCookie, invitation.id);
  assert.equal(actualMemberResend.status, 403, "An actual organization-member session must not resend an invitation");
  const memberCanceledResend = await resendInvitationAction(
    verifiedRecipientCookie,
    canceledInvitation.id,
  );
  assert.equal(
    memberCanceledResend.status,
    403,
    "An unauthorized member must not distinguish a canceled invitation from an authorized status conflict",
  );
  const memberAcceptedResend = await resendInvitationAction(
    verifiedRecipientCookie,
    acceptanceInvitation.id,
  );
  assert.equal(
    memberAcceptedResend.status,
    403,
    "An unauthorized member must not distinguish an accepted invitation from an authorized status conflict",
  );

  const memberCancelAttempt = await postInvitationAction(
    "organization/cancel-invitation",
    verifiedRecipientCookie,
    { invitationId: invitation.id },
  );
  assert.equal(memberCancelAttempt.status, 403, "A member must not cancel an organization's pending invitation");
  const stillPendingAfterMemberCancel = await pool.query(
    'SELECT "status" FROM auth.invitation WHERE "id" = $1',
    [invitation.id],
  );
  assert.equal(stillPendingAfterMemberCancel.rows[0].status, "pending");

  // Create a separate pending invitation for the admin cancellation path.
  // Keep the first invitation pending to preserve the lifecycle-audit assertion below.
  const adminCancellationEmail = "admin-cancel-" + randomUUID() + "@example.test";
  const adminCancellationCreate = await postInvitationAction(
    "organization/invite-member",
    ownerCookie,
    { email: adminCancellationEmail, role: "member", organizationId },
  );
  const adminCancellationInvitation = await readJson(
    adminCancellationCreate,
    "Create invitation for admin cancellation",
  );

  // Elevate only the disposable fixture membership to verify the real admin
  // permission path without exposing a role-editing feature in the product.
  await pool.query(
    'UPDATE auth.member SET "role" = $1 WHERE "organizationId" = $2 AND "userId" = $3',
    ["admin", organizationId, acceptedUser.rows[0].id],
  );
  const activateAdminOrganization = await authFetch("organization/set-active", {
    method: "POST",
    headers: {
      cookie: verifiedRecipientCookie,
      "content-type": "application/json",
    },
    body: JSON.stringify({ organizationId }),
  });
  assert.equal(activateAdminOrganization.status, 200);
  const adminOrganizationsPage = await fetch(new URL("/organizations", baseUrl), {
    headers: { cookie: verifiedRecipientCookie },
    redirect: "manual",
  });
  assert.equal(adminOrganizationsPage.status, 200);
  const adminOrganizationsHtml = await adminOrganizationsPage.text();
  assert.ok(adminOrganizationsHtml.includes("Pending invitations"));
  assert.ok(adminOrganizationsHtml.includes(invitedEmail));
  assert.ok(adminOrganizationsHtml.includes(adminCancellationEmail));
  assert.ok(
    adminOrganizationsHtml.includes("Resend invitation for " + adminCancellationEmail),
    "An admin with invitation:create permission must see the resend control",
  );
  assert.ok(
    adminOrganizationsHtml.includes("Cancel invitation for " + adminCancellationEmail),
    "An admin with cancellation permission must see the cancel control",
  );

  const adminInvitationBeforeResend = await pool.query(
    'SELECT "expiresAt" FROM auth.invitation WHERE "id" = $1',
    [adminCancellationInvitation.id],
  );
  const adminFirstResendWindow = Math.floor(Date.now() / (60 * 60 * 1_000));
  const adminResendResponse = await resendInvitationAction(
    verifiedRecipientCookie,
    adminCancellationInvitation.id,
  );
  assert.equal(adminResendResponse.status, 200, "An admin with invitation:create permission can resend");
  const adminResendData = await adminResendResponse.json();
  assert.equal(adminResendData.resent, true);
  assert.ok(
    new Date(adminResendData.expiresAt).getTime() >=
      new Date(adminInvitationBeforeResend.rows[0].expiresAt).getTime(),
    "Admin resend must not shorten the invitation expiry",
  );

  // Exercise provider quota and HTTP 429/Retry-After mapping through the
  // disposable-PostgreSQL route. Keep retrying across an hour boundary so the
  // assertion never silently skips the quota branch.
  let providerQuotaWindow = Math.floor(Date.now() / (60 * 60 * 1_000));
  let providerAttemptsInWindow =
    providerQuotaWindow === adminFirstResendWindow ? 1 : 0;
  let providerQuotaAttemptsTotal = 0;
  const providerQuotaInvitationIds = [];
  while (providerAttemptsInWindow < 10 && providerQuotaAttemptsTotal < 100) {
    const windowBeforeAttempt = Math.floor(Date.now() / (60 * 60 * 1_000));
    if (windowBeforeAttempt !== providerQuotaWindow) {
      providerQuotaWindow = windowBeforeAttempt;
      providerAttemptsInWindow = 0;
    }

    const quotaInvitationCreate = await postInvitationAction(
      "organization/invite-member",
      ownerCookie,
      {
        email: "admin-provider-quota-" + providerQuotaAttemptsTotal + "-" + randomUUID() + "@example.test",
        role: "member",
        organizationId,
      },
    );
    const quotaInvitation = await readJson(
      quotaInvitationCreate,
      "Create invitation for admin provider quota",
    );
    providerQuotaInvitationIds.push(quotaInvitation.id);
    const quotaResend = await resendInvitationAction(
      verifiedRecipientCookie,
      quotaInvitation.id,
    );
    assert.equal(quotaResend.status, 200, "Provider quota setup resend should succeed");
    assert.equal((await quotaResend.json()).resent, true);
    const windowAfterAttempt = Math.floor(Date.now() / (60 * 60 * 1_000));
    if (windowAfterAttempt === providerQuotaWindow) {
      providerAttemptsInWindow += 1;
    } else {
      providerQuotaWindow = windowAfterAttempt;
      providerAttemptsInWindow = 0;
    }
    providerQuotaAttemptsTotal += 1;
  }
  assert.equal(
    providerAttemptsInWindow,
    10,
    "The integration test must collect ten provider attempts in one UTC-hour window before asserting the eleventh",
  );

  const providerQuotaDeniedCreate = await postInvitationAction(
    "organization/invite-member",
    ownerCookie,
    {
      email: "admin-provider-quota-denied-" + randomUUID() + "@example.test",
      role: "member",
      organizationId,
    },
  );
  const providerQuotaDeniedInvitation = await readJson(
    providerQuotaDeniedCreate,
    "Create invitation after exhausting admin provider quota",
  );
  const providerQuotaExpiryBefore = await pool.query(
    'SELECT "status", "expiresAt" FROM auth.invitation WHERE "id" = $1',
    [providerQuotaDeniedInvitation.id],
  );
  const providerQuotaDenied = await resendInvitationAction(
    verifiedRecipientCookie,
    providerQuotaDeniedInvitation.id,
  );
  assert.equal(providerQuotaDenied.status, 429, "The eleventh provider attempt must be rate limited");
  assert.ok(Number(providerQuotaDenied.headers.get("retry-after")) > 0);
  const providerQuotaExpiryAfter = await pool.query(
    'SELECT "status", "expiresAt" FROM auth.invitation WHERE "id" = $1',
    [providerQuotaDeniedInvitation.id],
  );
  assert.equal(providerQuotaExpiryAfter.rows[0].status, providerQuotaExpiryBefore.rows[0].status);
  assert.equal(
    new Date(providerQuotaExpiryAfter.rows[0].expiresAt).getTime(),
    new Date(providerQuotaExpiryBefore.rows[0].expiresAt).getTime(),
    "Provider quota rejection must not mutate invitation expiry",
  );

  for (const quotaInvitationId of providerQuotaInvitationIds) {
    const quotaInvitationCancel = await postInvitationAction(
      "organization/cancel-invitation",
      verifiedRecipientCookie,
      { invitationId: quotaInvitationId },
    );
    await readJson(quotaInvitationCancel, "Clean up provider quota invitation");
  }
  const providerQuotaDeniedCancel = await postInvitationAction(
    "organization/cancel-invitation",
    verifiedRecipientCookie,
    { invitationId: providerQuotaDeniedInvitation.id },
  );
  await readJson(providerQuotaDeniedCancel, "Clean up provider quota rejected invitation");

  const adminCancelResponse = await postInvitationAction(
    "organization/cancel-invitation",
    verifiedRecipientCookie,
    { invitationId: adminCancellationInvitation.id },
  );
  await readJson(adminCancelResponse, "Admin cancels a pending organization invitation");
  const canceledByAdmin = await pool.query(
    'SELECT "status" FROM auth.invitation WHERE "id" = $1',
    [adminCancellationInvitation.id],
  );
  assert.equal(canceledByAdmin.rows[0].status, "canceled");
  const adminPageAfterCancel = await fetch(new URL("/organizations", baseUrl), {
    headers: { cookie: verifiedRecipientCookie },
    redirect: "manual",
  });
  assert.equal(adminPageAfterCancel.status, 200);
  const adminHtmlAfterCancel = await adminPageAfterCancel.text();
  assert.equal(adminHtmlAfterCancel.includes(adminCancellationEmail), false);
  assert.ok(adminHtmlAfterCancel.includes(invitedEmail), "Admin cancellation must not remove another pending invitation");

  const recipientOrganizationResponse = await organizationApiRequest(
    "GET",
    verifiedRecipientCookie,
  );
  assert.equal(recipientOrganizationResponse.status, 200);
  const recipientOrganizations = await recipientOrganizationResponse.json();
  assert.deepEqual(
    recipientOrganizations.map((organization) => organization.id),
    [organizationId],
    "Organization listing must be limited to the signed-in user's canonical memberships",
  );
  assert.equal(
    recipientOrganizations.some(
      (organization) => organization.id === organizations.createdOrganizationId,
    ),
    false,
    "A member of one organization must not see another organization's listing",
  );

  const repeatedAcceptance = await postInvitationAction(
    "organization/accept-invitation",
    verifiedRecipientCookie,
    { invitationId: acceptanceInvitation.id },
  );
  assert.equal(repeatedAcceptance.status, 400, "A consumed invitation must not be accepted twice");

  const staleOrganizationId = randomUUID();
  await pool.query(
    'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW())',
    [staleOrganizationId, "Stale Active Organization", "stale-" + staleOrganizationId],
  );
  await pool.query(
    'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") VALUES ($1, $2, $3, $4, NOW())',
    [randomUUID(), staleOrganizationId, ownerUserId, "owner"],
  );
  const setStaleActiveOrganization = await authFetch("organization/set-active", {
    method: "POST",
    headers: {
      cookie: ownerCookie,
      "content-type": "application/json",
    },
    body: JSON.stringify({ organizationId: staleOrganizationId }),
  });
  assert.equal(setStaleActiveOrganization.status, 200);
  await pool.query(
    'DELETE FROM auth.member WHERE "organizationId" = $1 AND "userId" = $2',
    [staleOrganizationId, ownerUserId],
  );
  try {
    const staleOrganizationPage = await fetch(new URL("/organizations", baseUrl), {
      headers: { cookie: ownerCookie },
      redirect: "manual",
    });
    assert.equal(staleOrganizationPage.status, 200, "A stale active organization must not break the organization switcher");
    const staleOrganizationHtml = await staleOrganizationPage.text();
    assert.ok(staleOrganizationHtml.includes("Your organizations"));
    assert.equal(staleOrganizationHtml.includes("Pending invitations"), false);
  } finally {
    await pool.query(
      'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") VALUES ($1, $2, $3, $4, NOW())',
      [randomUUID(), staleOrganizationId, ownerUserId, "owner"],
    );
    const restoreFromStaleOrganization = await authFetch("organization/set-active", {
      method: "POST",
      headers: {
        cookie: ownerCookie,
        "content-type": "application/json",
      },
      body: JSON.stringify({ organizationId }),
    });
    assert.equal(restoreFromStaleOrganization.status, 200);
  }

  // Use a separate disposable organization so the same already verified
  // recipient session can exercise expiry without another sign-in request.
  const expiryOrganizationId = randomUUID();
  const expiryOrganizationSlug = "expiry-" + expiryOrganizationId;
  await pool.query(
    'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW())',
    [expiryOrganizationId, "Invitation Expiry " + expiryOrganizationId, expiryOrganizationSlug],
  );
  await pool.query(
    'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") VALUES ($1, $2, $3, $4, NOW())',
    [randomUUID(), expiryOrganizationId, ownerUserId, "owner"],
  );

  const expiredResponse = await postInvitationAction(
    "organization/invite-member",
    ownerCookie,
    { email: recipientEmail, role: "member", organizationId: expiryOrganizationId },
  );
  const expiredInvitation = await readJson(expiredResponse, "Create invitation to expire");
  await pool.query(
    'UPDATE auth.invitation SET "expiresAt" = NOW() - INTERVAL \'1 minute\' WHERE "id" = $1',
    [expiredInvitation.id],
  );

  const activateExpiryOrganization = await authFetch("organization/set-active", {
    method: "POST",
    headers: {
      cookie: ownerCookie,
      "content-type": "application/json",
    },
    body: JSON.stringify({ organizationId: expiryOrganizationId }),
  });
  assert.equal(activateExpiryOrganization.status, 200);
  try {
    const expiredOrganizationsPage = await fetch(new URL("/organizations", baseUrl), {
      headers: { cookie: ownerCookie },
      redirect: "manual",
    });
    assert.equal(expiredOrganizationsPage.status, 200);
    const expiredOrganizationsHtml = await expiredOrganizationsPage.text();
    assert.ok(expiredOrganizationsHtml.includes(recipientEmail));
    assert.ok(expiredOrganizationsHtml.includes("Expired"), "Expired pending invitations must be labeled explicitly");
    assert.equal(
      expiredOrganizationsHtml.includes("Resend invitation for " + recipientEmail),
      false,
      "Expired invitations must not show the resend action",
    );
    const expiryBeforeRejectedResend = await pool.query(
      'SELECT "status", "expiresAt" FROM auth.invitation WHERE "id" = $1',
      [expiredInvitation.id],
    );
    const expiredResend = await resendInvitationAction(ownerCookie, expiredInvitation.id);
    assert.equal(expiredResend.status, 409, "Expired invitations must not be resent");
    const expiryAfterRejectedResend = await pool.query(
      'SELECT "status", "expiresAt" FROM auth.invitation WHERE "id" = $1',
      [expiredInvitation.id],
    );
    assert.equal(expiryAfterRejectedResend.rows[0].status, "pending");
    assert.equal(
      new Date(expiryAfterRejectedResend.rows[0].expiresAt).getTime(),
      new Date(expiryBeforeRejectedResend.rows[0].expiresAt).getTime(),
      "A rejected resend must not change an expired invitation",
    );
  } finally {
    const restoreOwnerOrganization = await authFetch("organization/set-active", {
      method: "POST",
      headers: {
        cookie: ownerCookie,
        "content-type": "application/json",
      },
      body: JSON.stringify({ organizationId }),
    });
    assert.equal(restoreOwnerOrganization.status, 200);
  }

  const expiredAcceptance = await postInvitationAction(
    "organization/accept-invitation",
    verifiedRecipientCookie,
    { invitationId: expiredInvitation.id },
  );
  assert.equal(expiredAcceptance.status, 400, "An expired invitation must not be accepted");
  const expiredMembership = await pool.query(
    'SELECT "id" FROM auth.member WHERE "organizationId" = $1 AND "userId" = $2',
    [expiryOrganizationId, acceptedUser.rows[0].id],
  );
  assert.equal(expiredMembership.rowCount, 0, "An expired invitation created a membership");

  await pool.query('DELETE FROM auth.invitation WHERE "id" = $1', [expiredInvitation.id]);
  await pool.query(
    'DELETE FROM auth.member WHERE "organizationId" = $1 AND "userId" = $2',
    [expiryOrganizationId, ownerUserId],
  );
  await pool.query('DELETE FROM auth.organization WHERE "id" = $1', [expiryOrganizationId]);

  // Create more pending invitations than the page is allowed to materialize.
  const boundedInvitations = Array.from({ length: 101 }, (_, index) => ({
    id: randomUUID(),
    email: "bounded-" + index + "-" + randomUUID() + "@example.test",
    sort_index: index,
  }));
  await pool.query(
    `INSERT INTO auth.invitation
      ("id", "email", "inviterId", "organizationId", "role", "status", "createdAt", "expiresAt")
     SELECT generated.id, generated.email, $2, $1, 'member', 'pending',
       NOW() + generated.sort_index * INTERVAL '1 second', NOW() + INTERVAL '7 days'
     FROM jsonb_to_recordset($3::jsonb) AS generated(id text, email text, sort_index integer)`,
    [organizationId, ownerUserId, JSON.stringify(boundedInvitations)],
  );
  const boundedPageResponse = await fetch(new URL("/organizations", baseUrl), {
    headers: { cookie: ownerCookie },
    redirect: "manual",
  });
  assert.equal(boundedPageResponse.status, 200);
  const boundedPageHtml = await boundedPageResponse.text();
  assert.ok(boundedPageHtml.includes("100+"), "The page must disclose that the pending invitation list is truncated");
  assert.ok(
    boundedPageHtml.includes("Showing the newest 100 pending invitations"),
    "The page must explain that additional pending invitations are not shown",
  );
  assert.ok(
    boundedPageHtml.includes(boundedInvitations[100].email),
    "The newest pending invitation should be included in the bounded result",
  );
  assert.equal(
    boundedPageHtml.includes(boundedInvitations[0].email),
    false,
    "The oldest invitation beyond the 100-row bound must not be rendered",
  );
  await pool.query(
    'DELETE FROM auth.invitation WHERE "id" = ANY($1::text[])',
    [boundedInvitations.map((invitation) => invitation.id)],
  );

  const pendingRows = await pool.query(
    'SELECT COUNT(*)::integer AS count FROM auth.invitation WHERE "organizationId" = $1 AND "status" = $2',
    [organizationId, "pending"],
  );
  assert.ok(pendingRows.rows[0].count >= 1, "Expected the still-open invitation row to be retained for lifecycle audit");
}

async function main() {
  try {
    // Registration must require mailbox verification before any session can be issued.
    const signup = await authFetch("sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, email, password }),
    });
    await readJson(signup, "Registration");

    const resetRedirectTo = new URL("/reset-password", baseUrl).toString();
    const knownAccountReset = await authFetch("request-password-reset", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, redirectTo: resetRedirectTo }),
    });
    const knownAccountResetResult = await readJson(
      knownAccountReset,
      "Password reset request for an existing account",
    );

    const unknownAccountReset = await authFetch("request-password-reset", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "missing-" + randomUUID() + "@example.test",
        redirectTo: resetRedirectTo,
      }),
    });
    const unknownAccountResetResult = await readJson(
      unknownAccountReset,
      "Password reset request for an unknown account",
    );
    assert.deepEqual(
      knownAccountResetResult,
      unknownAccountResetResult,
      "Password reset requests must not disclose whether an account exists",
    );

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

    const unverifiedSignIn = await authFetch("sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, rememberMe: true }),
    });
    assert.equal(unverifiedSignIn.status, 403, "Unverified users must not obtain a session");
    const unverifiedPayload = await unverifiedSignIn.json();
    assert.equal(unverifiedPayload.code, "EMAIL_NOT_VERIFIED");
    assert.equal(
      (unverifiedSignIn.headers.get("set-cookie") ?? "").includes("session_token"),
      false,
      "Blocked sign-in must not issue a session cookie",
    );
    const sessionsBeforeVerification = await pool.query(
      'SELECT "id" FROM auth."session" WHERE "userId" = $1',
      [user.id],
    );
    assert.equal(sessionsBeforeVerification.rowCount, 0, "An unverified sign-in attempt must not persist a session");

    const verificationDestination = await verifyAccountEmail({
      baseUrl,
      email,
      userId: user.id,
      secret: process.env.BETTER_AUTH_SECRET,
    });
    assert.equal(verificationDestination.pathname, "/email-verified");
    const verifiedUser = await pool.query(
      'SELECT "emailVerified" FROM auth."user" WHERE "id" = $1',
      [user.id],
    );
    assert.equal(verifiedUser.rows[0].emailVerified, true, "The verification callback did not mark the user verified");

    const cookieHeader = await signInWithCookie(email, password, "Sign-in after email verification");

    const sessionResponse = await authFetch("get-session", {
      headers: { cookie: cookieHeader },
    });
    const sessionData = await readJson(sessionResponse, "Cookie session");
    assert.equal(sessionData.user?.id, user.id, "Cookie session resolved a different user");

    const organizations = await verifyOrganizationModel(user.id, cookieHeader);
    const organizationManagement = await verifyOrganizationManagement(
      user.id,
      cookieHeader,
      organizations,
    );
    await verifyInvitationLifecycle(user.id, cookieHeader, {
      ...organizations,
      ...organizationManagement,
    });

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
    assert.ok(profileHtml.includes("Verified"), "Profile page did not render the account verification state");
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

    console.log("Better Auth mandatory email verification, organization membership, verified invitation lifecycle, profile/session resolution, sign-out revocation, and API JWT/JWKS verification passed.");
  } finally {
    await pool.end();
  }
}

await main();
