import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { realpath, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { Pool } from "pg";
import { verifyAccountEmail } from "./email-verification-fixture.mjs";
import { waitForActiveOrganizationSession, waitForOrganizationRouteRefresh } from "./multi-browser-organization-smoke-helpers.mjs";
import { classifyRscStreamFailure } from "./multi-browser-rsc-stream-diagnostics.mjs";

const expectedPlaywrightVersion = "1.65.2";
const baseUrl = new URL(process.env.MULTI_BROWSER_BASE_URL ?? "http://127.0.0.1:4317");
const databaseUrl = process.env.DATABASE_URL;

assert.equal(baseUrl.protocol, "http:", "Approval delegation smoke must use local HTTP");
assert.ok(["127.0.0.1", "localhost", "::1"].includes(baseUrl.hostname), "Browser origin must be loopback");
assert.equal(baseUrl.username, "");
assert.equal(baseUrl.password, "");
assert.equal(baseUrl.search, "");
assert.equal(baseUrl.hash, "");
assert.ok(databaseUrl, "DATABASE_URL must point at disposable CI PostgreSQL");

const cliPath = process.env.PLAYWRIGHT_CLI;
assert.equal(typeof cliPath, "string", "PLAYWRIGHT_CLI must identify pinned Playwright");
const playwrightRoot = dirname(await realpath(cliPath));
const manifest = JSON.parse(await readFile(join(playwrightRoot, "package.json"), "utf8"));
assert.equal(manifest.name, "playwright");
assert.equal(manifest.version, expectedPlaywrightVersion);

const { chromium, firefox, webkit } = await import(pathToFileURL(join(playwrightRoot, "index.mjs")).href);
const engines = [
  { name: "Chromium", browserType: chromium },
  { name: "Firefox", browserType: firefox },
  { name: "WebKit", browserType: webkit },
];

const password = "Cross-Browser-Delegation-E2E-Password-123";
let ownerEmail = "";
let adminEmail = "";
let organizationName = "";
let organizationSlug = "";

let ownerId = null;
let adminId = null;
let organizationId = null;
let accountsRegistered = false;
const cleanupErrors = [];

function configureEngineFixture() {
  // API management read limits are principal-scoped; isolate each browser engine
  // so one engine cannot consume another engine's approval-read budget.
  const suffix = randomUUID();
  ownerEmail = `qa-delegation-owner-${suffix}@example.test`;
  adminEmail = `qa-delegation-admin-${suffix}@example.test`;
  organizationName = `Approval Delegation ${suffix.slice(0, 8)}`;
  organizationSlug = `approval-delegation-${suffix.slice(0, 12)}`;
  ownerId = null;
  adminId = null;
  organizationId = null;
  accountsRegistered = false;
  cleanupErrors.length = 0;
}

const rscFallbackPaths = new Set([
  "/profile",
  "/organizations",
  "/dashboard/approvals",
]);

function knownWebKitDiagnostic(message) {
  const prefix = "/" + baseUrl.host + "/";
  const suffixText = " due to access control checks.";
  if (!message.startsWith(prefix) || !message.endsWith(suffixText)) return false;
  const resource = message.slice(prefix.length, -suffixText.length);
  return resource === "__nextjs_original-stack-frames" ||
    resource.startsWith("profile?_rsc=") ||
    resource.startsWith("organizations?_rsc=") ||
    resource.startsWith("dashboard/approvals?_rsc=") ||
    resource.startsWith("dashboard/approvals?");
}

function knownRscFallbackPath(requestUrl) {
  let url;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  if (
    url.origin !== baseUrl.origin ||
    !url.searchParams.has("_rsc") ||
    !rscFallbackPaths.has(url.pathname)
  ) {
    return null;
  }
  return url.pathname;
}

async function register(page, name, email) {
  await page.goto(new URL("/sign-up", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.locator('input[name="confirmPassword"]').waitFor({ state: "visible" });
  await page.locator('input[name="name"]').fill(name);
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('input[name="confirmPassword"]').fill(password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(
    (url) => url.pathname === "/sign-in" && url.searchParams.get("registered") === "1",
    { timeout: 60_000, waitUntil: "domcontentloaded" },
  );
  assert.match((await page.locator("body").textContent()) ?? "", /If your registration was accepted/);
}

async function signIn(page, email) {
  await page.goto(new URL("/sign-in?callbackURL=%2Fprofile", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.locator('input[name="email"]').waitFor({ state: "visible" });
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL((url) => url.pathname === "/profile", { timeout: 60_000, waitUntil: "domcontentloaded" });
  await page.waitForFunction((address) => (document.body?.textContent ?? "").includes(address), email, { timeout: 60_000 });
}

async function signOut(page) {
  await page.goto(new URL("/profile", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.locator("button.auth-submit").waitFor({ state: "visible", timeout: 30_000 });
  await page.locator("button.auth-submit").click();
  await page.waitForURL((url) => url.pathname === "/sign-in", { timeout: 60_000, waitUntil: "domcontentloaded" });
}

async function ensureAccounts(pool, page) {
  if (accountsRegistered) return;

  await register(page, "Cross-browser Delegation Owner", ownerEmail);
  const owner = await pool.query('SELECT "id" FROM auth."user" WHERE "email" = $1 LIMIT 1', [ownerEmail]);
  assert.equal(owner.rowCount, 1, "Owner test account was not persisted");
  ownerId = owner.rows[0].id;
  await verifyAccountEmail({
    baseUrl, email: ownerEmail, userId: ownerId,
    secret: process.env.BETTER_AUTH_SECRET,
  });

  await register(page, "Cross-browser Delegation Admin", adminEmail);
  const admin = await pool.query('SELECT "id" FROM auth."user" WHERE "email" = $1 LIMIT 1', [adminEmail]);
  assert.equal(admin.rowCount, 1, "Admin test account was not persisted");
  adminId = admin.rows[0].id;
  await verifyAccountEmail({
    baseUrl, email: adminEmail, userId: adminId,
    secret: process.env.BETTER_AUTH_SECRET,
  });
  accountsRegistered = true;
}

async function ensureOrganization(pool) {
  if (organizationId) return;

  // Organization and membership setup is fixture provisioning, not the
  // behavior under test. Seed only this per-engine tenant in disposable CI
  // PostgreSQL; browser navigation, active-organization selection, policy
  // setup and every approval-delegation transition remain UI/API driven.
  organizationId = randomUUID();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW())',
      [organizationId, organizationName, organizationSlug],
    );
    await client.query(
      'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") VALUES ($1, $2, $3, $4, NOW()), ($5, $2, $6, $7, NOW())',
      [randomUUID(), organizationId, ownerId, "owner", randomUUID(), adminId, "admin"],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    organizationId = null;
    throw error;
  } finally {
    client.release();
  }
}

async function activateOrganization(page) {
  await page.goto(new URL("/organizations", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  // The organization card is server-rendered; wait for the client event handler
  // before clicking its controlled switch button in Firefox/WebKit.
  await page.waitForLoadState("networkidle");
  const card = page.locator(".organization-card").filter({
    has: page.getByRole("heading", { name: organizationName, exact: true }),
  });
  await card.waitFor({ state: "visible", timeout: 60_000 });
  const activeBadge = card.locator(".organization-active");
  let organizationRefresh = null;
  if (!(await activeBadge.isVisible().catch(() => false))) {
    const switchButton = card.locator(".organization-switch");
    await switchButton.waitFor({ state: "visible", timeout: 60_000 });
    // Register the origin- and route-scoped response before the click so the
    // refresh cannot race the listener. The helper also accepts a full-document
    // fallback if Next.js abandons the RSC stream.
    organizationRefresh = waitForOrganizationRouteRefresh(page, baseUrl);
    await switchButton.click();
    await page.getByText("Active organization updated.", { exact: true }).waitFor({
      state: "visible",
      timeout: 30_000,
    });
    const refreshResponse = await organizationRefresh;
    assert.ok(refreshResponse.ok(), "Organization route refresh must complete successfully");
  }
  await activeBadge.waitFor({ state: "visible", timeout: 60_000 });
  // The browser UI and canonical session are independent signals: both must
  // confirm the selected tenant before this scenario advances.
  await waitForActiveOrganizationSession(page, organizationId);
}

async function waitForPolicy(pool) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const result = await pool.query(
      "SELECT required_approvals, approval_delegation_enabled FROM public.approval_policy WHERE organization_id = $1",
      [organizationId],
    );
    if (result.rowCount === 1 &&
        result.rows[0].required_approvals === 1 &&
        result.rows[0].approval_delegation_enabled === true) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Owner policy did not enable one-vote approval delegation");
}

async function ensureDelegationPolicy(pool, page, engineName) {
  await page.goto(new URL("/dashboard/approvals", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  // Wait for client hydration before interacting with the controlled checkbox.
  await page.waitForLoadState("networkidle");
  await page.locator(".dashboard-approval-policy-form").waitFor({ state: "visible", timeout: 60_000 });
  await page.locator('select[name="requiredApprovals"]').selectOption("1");

  const toggle = page.locator('input[aria-label="Allow approval delegation"]');
  if (!(await toggle.isChecked())) {
    await toggle.check();
  }
  await page.waitForFunction(
    () => document.querySelector('input[name="approvalDelegationEnabled"]')?.value === "true",
    null,
    { timeout: 30_000 },
  );
  await page.locator(".dashboard-approval-policy-form button[type=\"submit\"]").click();
  await page.getByText(/Approval policy saved\./).waitFor({ state: "visible", timeout: 30_000 });
  await waitForPolicy(pool);
  console.log(engineName + ": owner saved one-vote policy with delegation enabled");
}

async function readLatestDelegation(pool, delegationId = null) {
  if (delegationId !== null) {
    assert.equal(typeof delegationId, "string", "Expected a persisted delegation UUID");
    assert.match(
      delegationId,
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i,
      "Expected delegation id to be a UUID from the disposable test fixture",
    );
  }

  const result = await pool.query(
    `SELECT id, status, duration_days, delegator_subject, delegate_subject, accepted_at, declined_at,
      revoked_at, revoked_by, expired_at, expires_at
    FROM public.approval_delegation
    WHERE organization_id = $1 AND delegator_subject = $2 AND delegate_subject = $3
      AND ($4::uuid IS NULL OR id = $4::uuid)
    ORDER BY created_at DESC, id DESC
    LIMIT 1`,
    [organizationId, ownerId, adminId, delegationId],
  );
  assert.equal(result.rowCount, 1, "Expected one delegation between the owner and admin");
  return result.rows[0];
}

async function waitForDelegationStatus(pool, expectedStatus, delegationId = null) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const delegation = await readLatestDelegation(pool, delegationId);
    if (delegation.status === expectedStatus) {
      return delegation;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Approval delegation did not transition to " + expectedStatus);
}

function findDelegationCard(page, direction, status) {
  return page.locator(".dashboard-approval-delegation-card")
    .filter({ has: page.getByText(direction, { exact: true }) })
    .filter({ has: page.getByText(status, { exact: true }) });
}

async function createPendingDelegation(page, pool) {
  const delegationSection = page.locator(".dashboard-approval-delegations");
  const createForm = delegationSection.locator(".dashboard-approval-delegation-create form");
  await createForm.locator('input[name="delegateEmail"]').fill(adminEmail);
  await createForm.locator('input[name="durationDays"]').fill("7");
  await createForm.locator('button[type="submit"]').click();
  await delegationSection.locator('[role="status"]').filter({
    hasText: "Delegation request sent. It becomes active only after the selected member accepts.",
  }).waitFor({ state: "visible", timeout: 60_000 });
  const delegation = await waitForDelegationStatus(pool, "pending");
  assert.equal(delegation.duration_days, 7);
  assert.equal(delegation.delegator_subject, ownerId);
  assert.equal(delegation.delegate_subject, adminId);
  return delegation;
}

async function assertAudit(pool, delegationId, action, actorId, actorType = "user") {
  const result = await pool.query(
    "SELECT actor_type, actor_id, action FROM public.audit_event " +
    "WHERE organization_id = $1 AND resource_type = 'approval_delegation' AND resource_id = $2 AND action = $3",
    [organizationId, delegationId, action],
  );
  assert.equal(result.rowCount, 1, "Expected one " + action + " audit event");
  assert.equal(result.rows[0].actor_type, actorType);
  assert.equal(result.rows[0].actor_id, actorId);
}

async function runEngine(name, browserType) {
  const browser = await browserType.launch({ headless: true });
  const pool = new Pool({ connectionString: databaseUrl, max: 2, connectionTimeoutMillis: 5_000 });
  const pageErrors = [];
  const ignoredDiagnostics = [];
  const failedRscRequests = [];
  const successfulDocumentResponses = [];
  const rscStreamFailures = [];
  const rscRequestStarts = new Map();
  let primaryError = null;
  let resourceCleanupError = null;

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.on("pageerror", (error) => {
      if (name === "WebKit" && knownWebKitDiagnostic(error.message)) {
        ignoredDiagnostics.push(error.message);
      } else if (
        (name === "WebKit" && error.name === "TypeError" && error.message === "Load failed") ||
        (name === "Firefox" && error.message === "Error in input stream")
      ) {
        // The current page URL can already have changed when a streamed RSC
        // request errors. Keep the exception timestamp and in-flight request
        // context; the final classifier will match it to the nearest failed
        // same-origin RSC request instead of blaming the page URL.
        rscStreamFailures.push({
          message: error.message,
          pagePath: new URL(page.url()).pathname,
          at: Date.now(),
          inFlightRscRequests: Array.from(rscRequestStarts.values()),
        });
      } else {
        pageErrors.push(error.message);
      }
    });
    page.on("request", (request) => {
      if (!["Firefox", "WebKit"].includes(name)) return;
      const pathname = knownRscFallbackPath(request.url());
      if (pathname) rscRequestStarts.set(request, { pathname, startedAt: Date.now() });
    });
    page.on("requestfinished", (request) => {
      rscRequestStarts.delete(request);
    });
    page.on("requestfailed", (request) => {
      if (!["Firefox", "WebKit"].includes(name)) return;
      const started = rscRequestStarts.get(request);
      const pathname = started?.pathname ?? knownRscFallbackPath(request.url());
      if (pathname) {
        failedRscRequests.push({
          pathname,
          startedAt: started?.startedAt ?? null,
          failedAt: Date.now(),
        });
      }
      rscRequestStarts.delete(request);
    });
    page.on("response", (response) => {
      if (
        !["Firefox", "WebKit"].includes(name) ||
        !response.ok() ||
        !response.request().isNavigationRequest() ||
        response.request().resourceType() !== "document"
      ) {
        return;
      }
      const url = new URL(response.url());
      if (url.origin === baseUrl.origin && rscFallbackPaths.has(url.pathname)) {
        successfulDocumentResponses.push({
          pathname: url.pathname,
          at: Date.now(),
          status: response.status(),
        });
      }
    });

    await ensureAccounts(pool, page);
    await signIn(page, ownerEmail);
    await ensureOrganization(pool);
    await activateOrganization(page);
    await ensureDelegationPolicy(pool, page, name);

    const delegationSection = page.locator(".dashboard-approval-delegations");
    const createForm = delegationSection.locator(".dashboard-approval-delegation-create form");
    await createForm.locator('input[name="delegateEmail"]').fill(adminEmail);
    await createForm.locator('input[name="durationDays"]').fill("7");
    await createForm.locator('button[type="submit"]').click();
    await delegationSection.locator('[role="status"]').filter({
      hasText: "Delegation request sent. It becomes active only after the selected member accepts.",
    }).waitFor({ state: "visible", timeout: 60_000 });

    const pending = await waitForDelegationStatus(pool, "pending");
    assert.equal(pending.duration_days, 7);
    assert.equal(pending.delegator_subject, ownerId);
    assert.equal(pending.delegate_subject, adminId);
    assert.equal(pending.accepted_at, null);
    assert.equal(pending.revoked_at, null);
    await assertAudit(pool, pending.id, "approval.delegation.created", ownerId);

    const outgoing = findDelegationCard(page, "Outgoing delegation", "Pending acceptance");
    await outgoing.waitFor({ state: "visible", timeout: 30_000 });
    await outgoing.getByText("Pending acceptance", { exact: true }).waitFor({ state: "visible" });
    assert.equal(await outgoing.getByRole("button", { name: "Accept", exact: true }).count(), 0);
    console.log(name + ": owner created a pending delegation and persisted its audit event");

    await signOut(page);
    await signIn(page, adminEmail);
    await activateOrganization(page);
    await page.goto(new URL("/dashboard/approvals", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle");

    const incoming = findDelegationCard(page, "Incoming delegation", "Pending acceptance");
    await incoming.waitFor({ state: "visible", timeout: 60_000 });
    await incoming.getByText("Pending acceptance", { exact: true }).waitFor({ state: "visible" });
    await incoming.getByRole("button", { name: "Accept", exact: true }).waitFor({ state: "visible" });
    await incoming.getByRole("button", { name: "Decline", exact: true }).waitFor({ state: "visible" });
    assert.equal(await incoming.getByRole("button", { name: "Revoke", exact: true }).count(), 0,
      name + " delegate must not be allowed to revoke an incoming grant");
    await incoming.getByRole("button", { name: "Accept", exact: true }).click();
    const acceptedIncoming = page.locator(".dashboard-approval-delegation-card")
      .filter({ has: page.getByText(/Delegation accepted\./) });
    await acceptedIncoming.waitFor({ state: "visible", timeout: 60_000 });
    await acceptedIncoming.getByText("Active", { exact: true }).waitFor({ state: "visible" });
    assert.equal(await acceptedIncoming.getByRole("button", { name: "Revoke", exact: true }).count(), 0,
      name + " delegate must not be allowed to revoke an accepted incoming grant");

    const accepted = await waitForDelegationStatus(pool, "active");
    assert.equal(accepted.id, pending.id);
    assert.equal(accepted.accepted_at instanceof Date, true);
    assert.equal(accepted.revoked_at, null);
    await assertAudit(pool, pending.id, "approval.delegation.accepted", adminId);
    console.log(name + ": intended delegate accepted; active state and delegate audit actor verified");

    await signOut(page);
    await signIn(page, ownerEmail);
    await activateOrganization(page);
    await page.goto(new URL("/dashboard/approvals", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle");

    const activeOutgoing = findDelegationCard(page, "Outgoing delegation", "Active");
    await activeOutgoing.waitFor({ state: "visible", timeout: 60_000 });
    await activeOutgoing.getByText("Active", { exact: true }).waitFor({ state: "visible" });
    await activeOutgoing.getByRole("button", { name: "Revoke", exact: true }).click();
    const confirmation = activeOutgoing.locator(".dashboard-approval-delegation-confirmation");
    await confirmation.waitFor({ state: "visible", timeout: 30_000 });
    await confirmation.getByRole("button", { name: "Confirm revocation", exact: true }).click();
    const revokedOutgoing = page.locator(".dashboard-approval-delegation-card")
      .filter({ has: page.getByText(/Delegation revoked\./) });
    await revokedOutgoing.waitFor({ state: "visible", timeout: 60_000 });
    await revokedOutgoing.getByText("Revoked", { exact: true }).waitFor({ state: "visible", timeout: 30_000 });
    assert.equal(await revokedOutgoing.getByRole("button", { name: "Revoke", exact: true }).count(), 0);

    const revoked = await waitForDelegationStatus(pool, "revoked");
    assert.equal(revoked.id, pending.id);
    assert.equal(revoked.accepted_at instanceof Date, true);
    assert.equal(revoked.revoked_at instanceof Date, true);
    assert.equal(revoked.revoked_by, ownerId);
    await assertAudit(pool, pending.id, "approval.delegation.revoked", ownerId);

    // The intended delegate can decline a separate pending grant; it is terminal and audited.
    const declineGrant = await createPendingDelegation(page, pool);
    await assertAudit(pool, declineGrant.id, "approval.delegation.created", ownerId);
    await signOut(page);
    await signIn(page, adminEmail);
    await activateOrganization(page);
    await page.goto(new URL("/dashboard/approvals", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle");

    const incomingToDecline = findDelegationCard(page, "Incoming delegation", "Pending acceptance");
    await incomingToDecline.waitFor({ state: "visible", timeout: 60_000 });
    await incomingToDecline.getByRole("button", { name: "Decline", exact: true }).click();
    await page.getByText(/Delegation declined\./).waitFor({ state: "visible", timeout: 60_000 });
    const declined = await waitForDelegationStatus(pool, "declined", declineGrant.id);
    assert.equal(declined.declined_at instanceof Date, true);
    assert.equal(declined.accepted_at, null);
    assert.equal(declined.revoked_at, null);
    const declinedIncoming = findDelegationCard(page, "Incoming delegation", "Declined").first();
    await declinedIncoming.waitFor({ state: "visible", timeout: 30_000 });
    assert.equal(await declinedIncoming.getByRole("button", { name: "Accept", exact: true }).count(), 0);
    assert.equal(await declinedIncoming.getByRole("button", { name: "Decline", exact: true }).count(), 0);
    assert.equal(await declinedIncoming.getByRole("button", { name: "Revoke", exact: true }).count(), 0);
    await assertAudit(pool, declineGrant.id, "approval.delegation.declined", adminId);
    console.log(name + ": intended delegate declined; terminal state and delegate audit actor verified");

    // Force an already-created pending grant past its deadline in disposable CI PostgreSQL.
    await signOut(page);
    await signIn(page, ownerEmail);
    await activateOrganization(page);
    await page.goto(new URL("/dashboard/approvals", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle");
    const expiringGrant = await createPendingDelegation(page, pool);
    await assertAudit(pool, expiringGrant.id, "approval.delegation.created", ownerId);
    const forcedExpiry = await pool.query(
      "UPDATE public.approval_delegation " +
      "SET expires_at = created_at + INTERVAL '1 millisecond' " +
      "WHERE id = $1 AND organization_id = $2 AND status = 'pending' " +
      "RETURNING expires_at",
      [expiringGrant.id, organizationId],
    );
    assert.equal(forcedExpiry.rowCount, 1, "Expected to move the disposable grant deadline into the past");
    assert.ok(forcedExpiry.rows[0].expires_at instanceof Date);
    assert.ok(forcedExpiry.rows[0].expires_at.getTime() < Date.now());

    await signOut(page);
    await signIn(page, adminEmail);
    await activateOrganization(page);
    await page.goto(new URL("/dashboard/approvals", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle");
    const expiredIncoming = findDelegationCard(page, "Incoming delegation", "Expired").first();
    await expiredIncoming.waitFor({ state: "visible", timeout: 60_000 });
    assert.equal(await expiredIncoming.getByRole("button", { name: "Accept", exact: true }).count(), 0);
    assert.equal(await expiredIncoming.getByRole("button", { name: "Decline", exact: true }).count(), 0);
    assert.equal(await expiredIncoming.getByRole("button", { name: "Revoke", exact: true }).count(), 0);
    console.log(name + ": expired incoming grant is visible without accept, decline or revoke actions");

    // Creating a replacement invokes the API's lazy expiry transition and records its service audit.
    await signOut(page);
    await signIn(page, ownerEmail);
    await activateOrganization(page);
    await page.goto(new URL("/dashboard/approvals", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle");
    const replacementGrant = await createPendingDelegation(page, pool);
    const expired = await waitForDelegationStatus(pool, "expired", expiringGrant.id);
    assert.equal(expired.expired_at instanceof Date, true);
    assert.equal(
      expired.expires_at instanceof Date,
      true,
      "Lazy expiry must preserve the non-null delegation deadline",
    );
    assert.ok(expired.expires_at.getTime() < Date.now());
    await assertAudit(
      pool,
      expiringGrant.id,
      "approval.delegation.expired",
      "approval-delegation-expiry",
      "service",
    );

    // The delegate-facing dashboard already verified the expired presentation.
    // Revisit the owner dashboard with a fresh URL to verify the replacement grant
    // is visible and can be revoked after the persisted expiry transition.
    await page.goto(
      new URL("/dashboard/approvals?delegation-smoke-refresh=" + randomUUID(), baseUrl).toString(),
      { waitUntil: "domcontentloaded" },
    );
    await page.waitForLoadState("networkidle");

    const replacementOutgoing = findDelegationCard(page, "Outgoing delegation", "Pending acceptance");
    const replacementCardVisible = await replacementOutgoing
      .waitFor({ state: "visible", timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    if (!replacementCardVisible) {
      const dashboardText = (await page.locator(".dashboard-approval-delegations").innerText()
        .catch(() => "delegation section missing"))
        .replaceAll(ownerEmail, "[owner]")
        .replaceAll(adminEmail, "[delegate]");
      const persistedRows = await pool.query(
        "SELECT status, duration_days, (expires_at > NOW()) AS deadline_future " +
        "FROM public.approval_delegation WHERE organization_id = $1 " +
        "AND delegator_subject = $2 AND delegate_subject = $3 " +
        "ORDER BY created_at DESC, id DESC",
        [organizationId, ownerId, adminId],
      );
      throw new Error(name + " owner replacement delegation card missing: " + JSON.stringify({
        url: new URL(page.url()).pathname,
        dashboardText,
        persistedRows: persistedRows.rows,
        replacementStatus: "pending (verified before dashboard refresh)",
      }));
    }
    await replacementOutgoing.getByRole("button", { name: "Revoke", exact: true }).click();
    const replacementConfirmation = replacementOutgoing.locator(".dashboard-approval-delegation-confirmation");
    await replacementConfirmation.waitFor({ state: "visible", timeout: 30_000 });
    await replacementConfirmation.getByRole("button", { name: "Confirm revocation", exact: true }).click();
    await page.getByText(/Delegation revoked\./).waitFor({ state: "visible", timeout: 60_000 });
    const replacementRevoked = await waitForDelegationStatus(pool, "revoked", replacementGrant.id);
    assert.equal(replacementRevoked.revoked_at instanceof Date, true);
    assert.equal(replacementRevoked.revoked_by, ownerId);
    await assertAudit(pool, replacementGrant.id, "approval.delegation.revoked", ownerId);
    console.log(name + ": lazy expiry persisted and audited; replacement slot was reusable and safely released");

    for (const failure of rscStreamFailures) {
      const classification = classifyRscStreamFailure({
        failure,
        failedRscRequests,
        successfulDocumentResponses,
      });
      if (classification.kind === "same-route-fallback") {
        ignoredDiagnostics.push(
          name + " RSC stream on " + classification.requestPath +
          " failed and recovered through its same-route document fallback (" + failure.message + ")",
        );
      } else if (classification.kind === "superseded-navigation") {
        ignoredDiagnostics.push(
          name + " RSC stream on " + classification.requestPath +
          " was superseded by successful document navigation to " +
          classification.navigationPath + " (" + failure.message + ")",
        );
      } else {
        pageErrors.push(
          "Unrecovered " + name + " RSC stream failure (" + failure.message +
          ", page at error " + failure.pagePath +
          ", correlated request " + (classification.requestPath ?? "none") +
          ", delta " + (classification.correlationDeltaMs ?? "n/a") + "ms" +
          ", " + classification.reason + ")",
        );
      }
    }
    assert.deepEqual(pageErrors, [], name + " browser errors: " + pageErrors.join("; "));

    if (ignoredDiagnostics.length > 0) {
      console.log(name + ": ignored " + ignoredDiagnostics.length +
        " narrowly scoped, recovered Next.js development-server diagnostic(s)");
    }
    console.log(name + ": request, delegate acceptance, owner revocation and audit lifecycle passed");
  } catch (error) {
    primaryError = error;
  } finally {
    const cleanupResults = await Promise.allSettled([pool.end(), browser.close()]);
    const cleanupErrorsForEngine = cleanupResults
      .filter((result) => result.status === "rejected")
      .map((result) => result.reason);
    if (cleanupErrorsForEngine.length > 0) {
      resourceCleanupError = new AggregateError(
        cleanupErrorsForEngine,
        name + " browser resource cleanup failed",
      );
    }
  }

  if (primaryError) {
    if (resourceCleanupError) {
      console.error(name + " cleanup also failed while preserving the browser test failure:", resourceCleanupError);
    }
    throw primaryError;
  }
  if (resourceCleanupError) throw resourceCleanupError;
}

async function cleanupFailedEngineDelegation() {
  if (!organizationId || !ownerId || !adminId) return;

  const pool = new Pool({ connectionString: databaseUrl, max: 1, connectionTimeoutMillis: 5_000 });
  try {
    await pool.query("BEGIN");
    const grants = await pool.query(
      "SELECT id FROM public.approval_delegation " +
      "WHERE organization_id = $1 AND delegator_subject = $2 AND delegate_subject = $3",
      [organizationId, ownerId, adminId],
    );
    for (const grant of grants.rows) {
      await pool.query(
        "DELETE FROM public.audit_event " +
        "WHERE organization_id = $1 AND resource_type = 'approval_delegation' AND resource_id = $2",
        [organizationId, grant.id],
      );
      await pool.query(
        "DELETE FROM public.approval_delegation WHERE id = $1 AND organization_id = $2",
        [grant.id, organizationId],
      );
    }
    await pool.query("COMMIT");
  } catch (error) {
    await pool.query("ROLLBACK").catch((rollbackError) => {
      console.error("QA-010 failed-engine grant cleanup rollback also failed:", rollbackError);
    });
    throw error;
  } finally {
    await pool.end();
  }
}

async function cleanupQuery(pool, description, sql, values) {
  try {
    await pool.query(sql, values);
  } catch (error) {
    console.error("QA-011 cleanup failed (" + description + "):", error);
    cleanupErrors.push(description);
  }
}

async function cleanupSharedFixtures() {
  const pool = new Pool({ connectionString: databaseUrl, max: 1, connectionTimeoutMillis: 5_000 });
  let cleanupOwnerId = ownerId;
  let cleanupAdminId = adminId;
  let cleanupOrganizationId = organizationId;
  try {
    if (!cleanupOwnerId) {
      const owner = await pool.query('SELECT "id" FROM auth."user" WHERE "email" = $1 LIMIT 1', [ownerEmail]);
      cleanupOwnerId = owner.rows[0]?.id ?? null;
    }
    if (!cleanupAdminId) {
      const admin = await pool.query('SELECT "id" FROM auth."user" WHERE "email" = $1 LIMIT 1', [adminEmail]);
      cleanupAdminId = admin.rows[0]?.id ?? null;
    }
    if (!cleanupOrganizationId) {
      const organization = await pool.query('SELECT "id" FROM auth.organization WHERE "slug" = $1 LIMIT 1', [organizationSlug]);
      cleanupOrganizationId = organization.rows[0]?.id ?? null;
    }
    if (cleanupOrganizationId) {
      await cleanupQuery(pool, "audit events", "DELETE FROM public.audit_event WHERE organization_id = $1", [cleanupOrganizationId]);
      await cleanupQuery(pool, "approval delegations", "DELETE FROM public.approval_delegation WHERE organization_id = $1", [cleanupOrganizationId]);
      await cleanupQuery(pool, "approval policy", "DELETE FROM public.approval_policy WHERE organization_id = $1", [cleanupOrganizationId]);
      await cleanupQuery(pool, "organization memberships",
        'DELETE FROM auth.member WHERE "organizationId" = $1', [cleanupOrganizationId]);
      await cleanupQuery(pool, "organization", 'DELETE FROM auth.organization WHERE "id" = $1', [cleanupOrganizationId]);
    }
    const userIds = [cleanupOwnerId, cleanupAdminId].filter((value) => typeof value === "string");
    if (userIds.length > 0) {
      await cleanupQuery(pool, "remaining user memberships",
        'DELETE FROM auth.member WHERE "userId" = ANY($1::text[])', [userIds]);
      await cleanupQuery(pool, "test accounts",
        'DELETE FROM auth."user" WHERE "id" = ANY($1::text[])', [userIds]);
    }
  } finally {
    await pool.end();
  }
  if (cleanupErrors.length > 0) {
    throw new Error("QA-010 cleanup did not complete: " + cleanupErrors.join(", "));
  }
}

let primaryError = null;
const engineFailures = [];
for (const engine of engines) {
  configureEngineFixture();
  try {
    await runEngine(engine.name, engine.browserType);
  } catch (error) {
    engineFailures.push({ engine: engine.name, error });
    console.error(engine.name + " approval delegation lifecycle failed; continuing with remaining engines:", error);
    try {
      await cleanupFailedEngineDelegation();
    } catch (cleanupError) {
      engineFailures.push({ engine: engine.name + " grant cleanup", error: cleanupError });
    }
  }

  try {
    await cleanupSharedFixtures();
  } catch (cleanupError) {
    engineFailures.push({ engine: engine.name + " fixture cleanup", error: cleanupError });
  }
}
if (engineFailures.length > 0) {
  primaryError = new AggregateError(
    engineFailures.map((failure) => failure.error),
    "Cross-browser approval delegation smoke failed in: " +
      engineFailures.map((failure) => failure.engine).join(", "),
  );
}

if (primaryError) throw primaryError;
console.log("Cross-browser approval delegation accept, revoke, decline and expiry lifecycle passed in Chromium, Firefox and WebKit.");
