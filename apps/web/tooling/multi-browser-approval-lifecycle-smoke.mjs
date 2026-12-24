import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { realpath, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { Pool } from "pg";
import { verifyAccountEmail } from "./email-verification-fixture.mjs";
import {
  waitForActiveOrganizationSession,
  waitForOrganizationRouteRefresh,
} from "./multi-browser-organization-smoke-helpers.mjs";

import {
  waitForPolicyFormHydration,
  waitForPolicyFormValues,
  waitForPolicySaveResult,
} from "./approval-test-helpers.mjs";
import { classifyRscStreamFailure } from "./multi-browser-rsc-stream-diagnostics.mjs";

const expectedPlaywrightVersion = "1.65.2";
const baseUrl = new URL(process.env.MULTI_BROWSER_BASE_URL ?? "http://127.0.0.1:4317");
const databaseUrl = process.env.DATABASE_URL;

assert.equal(baseUrl.protocol, "http:", "Approval lifecycle smoke must use local HTTP");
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

const password = "Cross-Browser-Approval-E2E-Password-123";
const suffix = randomUUID();
const ownerEmail = `qa-approval-owner-${suffix}@example.test`;
const adminEmail = `qa-approval-admin-${suffix}@example.test`;
const organizationName = `Approval Lifecycle ${suffix.slice(0, 8)}`;
const organizationSlug = `approval-lifecycle-${suffix.slice(0, 12)}`;

let ownerId = null;
let adminId = null;
let organizationId = null;
let accountsRegistered = false;
const cleanupErrors = [];

function knownWebKitDiagnostic(message) {
  const prefix = `/${baseUrl.host}/`;
  const suffixText = " due to access control checks.";
  if (!message.startsWith(prefix) || !message.endsWith(suffixText)) return false;
  const resource = message.slice(prefix.length, -suffixText.length);
  return resource === "__nextjs_original-stack-frames" ||
    resource.startsWith("profile?_rsc=") ||
    resource.startsWith("organizations?_rsc=") ||
    resource.startsWith("dashboard?_rsc=") ||
    resource.startsWith("dashboard/approvals?_rsc=");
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
  const profileUrl = new URL("/profile", baseUrl).toString();
  await page.goto(new URL("/sign-in?callbackURL=%2Fprofile", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  // Server-rendered inputs can be visible before React attaches the submit handler.
  await page.locator('form.auth-form[data-hydrated="true"]').waitFor({
    state: "visible",
    timeout: 15_000,
  });
  await page.locator('input[name="email"]').waitFor({ state: "visible" });
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('form button[type="submit"]').click();

  // WebKit can complete the Better Auth sign-in while the Next.js client-side
  // profile transition stalls. Verify the authenticated page, then fall back to
  // a full document request so the session cookie is checked by the server.
  const clientNavigation = await page.waitForFunction((address) => {
    const body = document.body?.textContent ?? "";
    if (window.location.pathname === "/profile" && body.includes(address)) return "profile";
    const error = document.querySelector('.auth-error[role="alert"]')?.textContent?.trim();
    if (window.location.pathname === "/sign-in" && error) return "error";
    return null;
  }, email, { timeout: 20_000 })
    .then((handle) => handle.jsonValue())
    .catch(() => null);

  if (clientNavigation !== "profile") {
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
    const currentText = (await page.locator("body").textContent().catch(() => "")) ?? "";
    if (new URL(page.url()).pathname !== "/profile" || !currentText.includes(email)) {
      await page.goto(profileUrl, { waitUntil: "domcontentloaded" });
    }
  }

  if (new URL(page.url()).pathname !== "/profile") {
    const signInError = await page.locator('.auth-error[role="alert"]').textContent().catch(() => null);
    const pageText = ((await page.locator("body").textContent().catch(() => "")) ?? "")
      .replace(/\s+/g, " ")
      .slice(0, 500);
    throw new Error(
      "Sign-in did not reach the authenticated profile for " + email +
      "; landed on " + page.url() + ". " +
      (signInError?.trim() || "No form error was rendered. Page text: " + pageText),
    );
  }

  await page.getByText(email, { exact: false }).waitFor({ state: "visible", timeout: 60_000 });
}

async function signOut(page, email) {
  await page.goto(new URL("/profile", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.getByText(email, { exact: false }).waitFor({ state: "visible", timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  await page.locator("button.auth-submit").waitFor({ state: "visible" });
  await page.locator("button.auth-submit").click();
  await page.waitForURL((url) => url.pathname === "/sign-in", { timeout: 60_000, waitUntil: "domcontentloaded" });
}

async function activateOrganization(page) {
  await page.goto(new URL("/organizations", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  const organizationCard = page.locator(".organization-card").filter({
    has: page.getByRole("heading", { name: organizationName, exact: true }),
  });
  await organizationCard.waitFor({ state: "visible", timeout: 60_000 });
  const activeBadge = organizationCard.locator(".organization-active");
  let organizationRefresh = null;
  if (!(await activeBadge.isVisible().catch(() => false))) {
    const switchButton = organizationCard.locator(".organization-switch");
    await switchButton.waitFor({ state: "visible", timeout: 60_000 });
    organizationRefresh = waitForOrganizationRouteRefresh(page, baseUrl);
    await switchButton.click();
  }

  await activeBadge.waitFor({ state: "visible", timeout: 60_000 });
  if (organizationRefresh) {
    const refreshResponse = await organizationRefresh;
    assert.ok(refreshResponse.ok(), "Organization route refresh must succeed");
  }
  await waitForActiveOrganizationSession(page, organizationId);
}

async function ensureAccounts(pool, page) {
  if (accountsRegistered) return;

  await register(page, "Cross-browser Approval Owner", ownerEmail);
  const owner = await pool.query('SELECT "id" FROM auth."user" WHERE "email" = $1 LIMIT 1', [ownerEmail]);
  assert.equal(owner.rowCount, 1, "Owner test account was not persisted");
  ownerId = owner.rows[0].id;
  await verifyAccountEmail({
    baseUrl, email: ownerEmail, userId: ownerId,
    secret: process.env.BETTER_AUTH_SECRET,
  });

  await register(page, "Cross-browser Approval Admin", adminEmail);
  const admin = await pool.query('SELECT "id" FROM auth."user" WHERE "email" = $1 LIMIT 1', [adminEmail]);
  assert.equal(admin.rowCount, 1, "Admin test account was not persisted");
  adminId = admin.rows[0].id;
  await verifyAccountEmail({
    baseUrl, email: adminEmail, userId: adminId,
    secret: process.env.BETTER_AUTH_SECRET,
  });
  accountsRegistered = true;
}

async function ensureOrganization(pool, page) {
  if (organizationId) return;

  await page.goto(new URL("/organizations", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.locator(".organization-create form").waitFor({ state: "visible", timeout: 60_000 });
  await page.locator('input[autocomplete="organization"]').fill(organizationName);
  await page.locator('input[autocomplete="off"]').fill(organizationSlug);
  await page.locator(".organization-create form button[type=\"submit\"]").click();
  await page.waitForFunction(
    (expected) => (document.body?.textContent ?? "").includes(expected),
    "Organization created. You are its owner.",
    { timeout: 60_000 },
  );

  organizationId = await page.evaluate(async (expectedName) => {
    const response = await fetch("/api/organizations", { credentials: "include" });
    if (!response.ok) return null;
    const organizations = await response.json();
    return organizations.find((item) => item.name === expectedName)?.id ?? null;
  }, organizationName);
  assert.equal(typeof organizationId, "string", "Owner-created organization was not returned");

  await pool.query(
    'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") VALUES ($1, $2, $3, $4, NOW())',
    [randomUUID(), organizationId, adminId, "admin"],
  );
}

async function ensureSingleApprovalPolicy(pool, page) {
  await page.goto(new URL("/dashboard/approvals", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("load");
  const policyForm = page.locator(".dashboard-approval-policy-form");
  await policyForm.waitFor({ state: "visible", timeout: 60_000 });
  await waitForPolicyFormHydration(page);

  const approvalsSelect = policyForm.locator('select[name="requiredApprovals"]');
  await approvalsSelect.selectOption("1");
  const expiryInput = policyForm.locator('input[name="requestExpiryDays"]');
  const expiry = Number(await expiryInput.inputValue());
  assert.ok(Number.isInteger(expiry) && expiry >= 1 && expiry <= 30, "Owner approval form must render a valid expiry window");
  const nextExpiryDays = expiry === 30 ? 29 : expiry + 1;
  await expiryInput.fill(String(nextExpiryDays));
  const delegationToggle = policyForm.locator('input[aria-label="Allow approval delegation"]');
  if (await delegationToggle.isChecked()) await delegationToggle.uncheck();

  await waitForPolicyFormValues(page, {
    requiredApprovals: 1,
    requestExpiryDays: nextExpiryDays,
    delegationEnabled: false,
  });

  await policyForm.locator('button[type="submit"]').click();
  await waitForPolicySaveResult(page, {
    requiredApprovals: 1,
    requestExpiryDays: nextExpiryDays,
    delegationEnabled: false,
  });

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const result = await pool.query(
      "SELECT required_approvals, request_expiry_days, approval_delegation_enabled " +
      "FROM public.approval_policy WHERE organization_id = $1",
      [organizationId],
    );
    if (result.rowCount === 1 &&
        result.rows[0].required_approvals === 1 &&
        result.rows[0].request_expiry_days === nextExpiryDays &&
        result.rows[0].approval_delegation_enabled === false) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Owner approval policy did not persist the one-admin-vote test policy");
}
async function seedLifecycleFixture(pool, engineName) {
  const fixture = {
    projectId: randomUUID(),
    environmentId: randomUUID(),
    flagId: randomUUID(),
    projectName: `Lifecycle ${engineName} ${randomUUID().slice(0, 6)}`,
    projectSlug: `qa008-${engineName.toLowerCase()}-${randomUUID().slice(0, 8)}`,
    environmentName: "Production",
    environmentKey: "production",
    flagKey: `qa008-${engineName.toLowerCase()}-${randomUUID().slice(0, 8)}`,
  };

  const connection = await pool.connect();
  try {
    await connection.query("BEGIN");
    await connection.query(
      "INSERT INTO public.project (id, organization_id, name, slug, updated_at) VALUES ($1, $2, $3, $4, NOW())",
      [fixture.projectId, organizationId, fixture.projectName, fixture.projectSlug],
    );
    await connection.query(
      "INSERT INTO public.environment (id, project_id, name, key, updated_at) VALUES ($1, $2, $3, $4, NOW())",
      [fixture.environmentId, fixture.projectId, fixture.environmentName, fixture.environmentKey],
    );
    await connection.query(
      "INSERT INTO public.feature_flag (id, project_id, key, name, updated_at) VALUES ($1, $2, $3, $4, NOW())",
      [fixture.flagId, fixture.projectId, fixture.flagKey, "Cross-browser approval lifecycle flag"],
    );
    await connection.query(
      "INSERT INTO public.flag_environment_config " +
      "(id, project_id, flag_id, environment_id, enabled, rollout_percentage, targeting, updated_at) " +
      "VALUES ($1, $2, $3, $4, FALSE, 100, $5::jsonb, NOW())",
      [randomUUID(), fixture.projectId, fixture.flagId, fixture.environmentId, JSON.stringify({ rules: [], segments: [] })],
    );
    await connection.query("COMMIT");
  } catch (error) {
    await connection.query("ROLLBACK").catch((rollbackError) => {
      console.error("QA-008 fixture rollback failed:", rollbackError);
    });
    throw error;
  } finally {
    connection.release();
  }
  return fixture;
}

async function readConfiguration(pool, fixture) {
  const result = await pool.query(
    "SELECT enabled FROM public.flag_environment_config WHERE flag_id = $1 AND environment_id = $2",
    [fixture.flagId, fixture.environmentId],
  );
  assert.equal(result.rowCount, 1, "Expected one persisted flag/environment configuration");
  return result.rows[0].enabled;
}

async function readLatestRequest(pool, fixture) {
  const result = await pool.query(
    "SELECT id, requested_by, decided_by, decided_at, cancelled_by, status, required_approvals, requested_state " +
    "FROM public.approval_request " +
    "WHERE organization_id = $1 AND project_id = $2 AND flag_id = $3 AND environment_id = $4 " +
    "ORDER BY created_at DESC, id DESC LIMIT 1",
    [organizationId, fixture.projectId, fixture.flagId, fixture.environmentId],
  );
  assert.equal(result.rowCount, 1, "Expected an approval request for the seeded target");
  return result.rows[0];
}

async function assertNoDecisions(pool, requestId) {
  const result = await pool.query(
    "SELECT COUNT(*)::int AS count FROM public.approval_decision WHERE approval_request_id = $1",
    [requestId],
  );
  assert.equal(result.rows[0].count, 0, "A requester-cancelled request must not contain an approval decision");
}


const rscFallbackPaths = new Set([
  "/profile",
  "/organizations",
  "/dashboard",
  "/dashboard/approvals",
]);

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

async function runEngine(name, browserType) {
  const browser = await browserType.launch({ headless: true });
  const pool = new Pool({ connectionString: databaseUrl, max: 2, connectionTimeoutMillis: 5_000 });
  const pageErrors = [];
  const ignoredDiagnostics = [];
  const failedRscRequests = [];
  const successfulDocumentResponses = [];
  const rscStreamFailures = [];
  const rscRequestStarts = new Map();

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
        // Next.js may abort an RSC fetch while it falls back to a document
        // navigation. Defer classification until the request and navigation
        // events establish whether this was recovered or truly lost.
        rscStreamFailures.push({
          message: error.message,
          pagePath: new URL(page.url()).pathname,
          at: Date.now(),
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
    await ensureOrganization(pool, page);
    await activateOrganization(page);
    await ensureSingleApprovalPolicy(pool, page);

    const fixture = await seedLifecycleFixture(pool, name);
    const dashboardPath = `/dashboard?projectId=${encodeURIComponent(fixture.projectId)}`;
    const requestButton = `button[aria-label="Request enable for ${fixture.flagKey} in ${fixture.environmentName}"]`;

    await page.goto(new URL(dashboardPath, baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: `${fixture.projectName} flags`, exact: true }).waitFor({ state: "visible", timeout: 60_000 });
    await page.locator(requestButton).waitFor({ state: "visible", timeout: 60_000 });
    await page.locator(requestButton).click();
    await page.locator(".dashboard-config-request [role=status]").filter({ hasText: /^Change request submitted\./ }).waitFor({ state: "visible", timeout: 60_000 });

    const firstRequest = await readLatestRequest(pool, fixture);
    assert.equal(firstRequest.status, "pending", `${name} first request must begin pending`);
    assert.equal(firstRequest.requested_by, ownerId, `${name} first request must identify the owner as requester`);
    assert.equal(firstRequest.required_approvals, 1);
    assert.equal(firstRequest.requested_state.enabled, true, `${name} first request should propose enabling the flag`);
    assert.equal(await readConfiguration(pool, fixture), false, `${name} submission must not change the active configuration`);

    await page.goto(new URL("/dashboard/approvals?status=pending", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    const requesterCard = page.locator(".dashboard-approval-card").filter({ hasText: "You submitted this request." });
    await requesterCard.waitFor({ state: "visible", timeout: 60_000 });
    const cancelRequestButton = requesterCard.locator('button.dashboard-danger-submit[data-hydrated="true"]');
    await cancelRequestButton.waitFor({ state: "visible", timeout: 30_000 });
    await cancelRequestButton.click();
    await requesterCard.locator(".dashboard-approval-cancel-confirmation").waitFor({ state: "visible", timeout: 30_000 });
    await requesterCard.locator(".dashboard-approval-cancel-confirmation button.dashboard-danger-submit").click();
    await page.waitForURL(
      (url) => url.pathname === "/dashboard/approvals" &&
        url.searchParams.get("status") === "cancelled" &&
        url.searchParams.get("notice") === "request-cancelled",
      { timeout: 60_000, waitUntil: "domcontentloaded" },
    );
    const cancelledRequest = await readLatestRequest(pool, fixture);
    assert.equal(cancelledRequest.id, firstRequest.id);
    assert.equal(cancelledRequest.status, "cancelled");
    assert.equal(cancelledRequest.cancelled_by, ownerId);
    await assertNoDecisions(pool, firstRequest.id);
    assert.equal(await readConfiguration(pool, fixture), false, `${name} cancellation must leave configuration disabled`);

    await page.goto(new URL(dashboardPath, baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await page.locator(requestButton).waitFor({ state: "visible", timeout: 60_000 });
    await page.locator(requestButton).click();
    await page.locator(".dashboard-config-request [role=status]").filter({ hasText: /^Change request submitted\./ }).waitFor({ state: "visible", timeout: 60_000 });
    const replacementRequest = await readLatestRequest(pool, fixture);
    assert.notEqual(replacementRequest.id, firstRequest.id, `${name} resubmission must create a new request`);
    assert.equal(replacementRequest.status, "pending");
    assert.equal(replacementRequest.requested_by, ownerId);
    assert.equal(replacementRequest.requested_state.enabled, true);
    assert.equal(await readConfiguration(pool, fixture), false, `${name} replacement request must remain unapplied`);

    await signOut(page, ownerEmail);

    await signIn(page, adminEmail);
    await activateOrganization(page);
    await page.goto(new URL("/dashboard/approvals?status=pending", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    const adminCard = page.locator(".dashboard-approval-card").filter({ hasText: fixture.flagId.slice(0, 8) });
    await adminCard.waitFor({ state: "visible", timeout: 60_000 });
    const approveButton = adminCard.locator("form button.dashboard-submit");
    await approveButton.waitFor({ state: "visible", timeout: 30_000 });
    assert.match(((await approveButton.textContent()) ?? "").trim(), /approve/i);
    await approveButton.click();
    await page.waitForURL(
      (url) => url.pathname === "/dashboard/approvals" &&
        url.searchParams.get("notice") === "decision-recorded",
      { timeout: 60_000, waitUntil: "domcontentloaded" },
    );
    await page.getByText("Approved", { exact: false }).first().waitFor({ state: "visible", timeout: 60_000 });

    const approvedRequest = await readLatestRequest(pool, fixture);
    assert.equal(approvedRequest.id, replacementRequest.id);
    assert.equal(approvedRequest.status, "approved");
    assert.equal(approvedRequest.requested_by, ownerId);
    assert.equal(approvedRequest.decided_by, adminId, `${name} approval must be recorded by the distinct admin`);
    const decision = await pool.query(
      "SELECT actor_id, decision FROM public.approval_decision WHERE approval_request_id = $1",
      [replacementRequest.id],
    );
    assert.equal(decision.rowCount, 1, `${name} must persist exactly one independent approval decision`);
    assert.equal(decision.rows[0].actor_id, adminId);
    assert.equal(decision.rows[0].decision, "approved");
    assert.equal(await readConfiguration(pool, fixture), true, `${name} configuration must change only after approval`);

    // The distinct admin must reject a second proposal to disable the already-enabled flag.
    await signOut(page, adminEmail);

    await signIn(page, ownerEmail);
    await activateOrganization(page);
    await page.goto(new URL(dashboardPath, baseUrl).toString(), { waitUntil: "domcontentloaded" });
    const disableRequestButton = page.getByRole("button", {
      name: `Request disable for ${fixture.flagKey} in ${fixture.environmentName}`,
      exact: true,
    });
    await disableRequestButton.waitFor({ state: "visible", timeout: 60_000 });
    await disableRequestButton.click();
    await page.locator(".dashboard-config-request [role=status]").filter({
      hasText: /^Change request submitted\./,
    }).waitFor({ state: "visible", timeout: 60_000 });

    const rejectionRequest = await readLatestRequest(pool, fixture);
    assert.notEqual(rejectionRequest.id, approvedRequest.id);
    assert.equal(rejectionRequest.status, "pending");
    assert.equal(rejectionRequest.requested_by, ownerId);
    assert.equal(rejectionRequest.requested_state.enabled, false);
    assert.equal(rejectionRequest.decided_by, null);
    assert.equal(rejectionRequest.decided_at, null);
    assert.equal(
      await readConfiguration(pool, fixture),
      true,
      `${name} disable proposal must not change the enabled configuration before a decision`,
    );

    await signOut(page, ownerEmail);

    await signIn(page, adminEmail);
    await activateOrganization(page);
    await page.goto(new URL("/dashboard/approvals?status=all", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    const rejectionAdminCard = page.locator(".dashboard-approval-card")
      .filter({ hasText: fixture.flagId.slice(0, 8) })
      .filter({ has: page.getByText("Pending", { exact: true }) });
    await rejectionAdminCard.waitFor({ state: "visible", timeout: 60_000 });
    const rejectButton = rejectionAdminCard.locator("form button.dashboard-danger-submit");
    await rejectButton.waitFor({ state: "visible", timeout: 30_000 });
    await rejectButton.click();
    await page.waitForURL(
      (url) => url.pathname === "/dashboard/approvals" &&
        url.searchParams.get("status") === "all" &&
        url.searchParams.get("notice") === "decision-recorded",
      { timeout: 60_000, waitUntil: "domcontentloaded" },
    );

    const rejectedFilterLink = page.getByRole("link", { name: "Rejected", exact: true });
    assert.equal(
      await rejectedFilterLink.getAttribute("href"),
      "/dashboard/approvals?status=rejected",
    );
    const rejectedCard = page.locator(".dashboard-approval-card")
      .filter({ hasText: fixture.flagId.slice(0, 8) })
      .filter({ has: page.getByText("Rejected", { exact: true }) });
    await rejectedCard.waitFor({ state: "visible", timeout: 60_000 });
    await rejectedCard.getByText("Decided", { exact: true }).waitFor({ state: "visible" });
    assert.equal(await rejectedCard.getByRole("button", { name: "Approve", exact: true }).count(), 0);
    assert.equal(await rejectedCard.getByRole("button", { name: "Reject", exact: true }).count(), 0);
    assert.equal(await rejectedCard.getByRole("button", { name: "Cancel request", exact: true }).count(), 0);

    const rejectedRequest = await readLatestRequest(pool, fixture);
    assert.equal(rejectedRequest.id, rejectionRequest.id);
    assert.equal(rejectedRequest.status, "rejected");
    assert.equal(rejectedRequest.requested_by, ownerId);
    assert.equal(rejectedRequest.decided_by, adminId, `${name} rejection must be recorded by the distinct admin`);
    assert.equal(rejectedRequest.decided_at instanceof Date, true);
    const rejectionDecision = await pool.query(
      "SELECT actor_id, decision FROM public.approval_decision WHERE approval_request_id = $1",
      [rejectionRequest.id],
    );
    assert.equal(rejectionDecision.rowCount, 1, `${name} must persist exactly one rejection decision`);
    assert.equal(rejectionDecision.rows[0].actor_id, adminId);
    assert.equal(rejectionDecision.rows[0].decision, "rejected");
    const rejectionAudit = await pool.query(
      "SELECT actor_type, actor_id, action FROM public.audit_event " +
      "WHERE organization_id = $1 AND resource_type = 'approval_request' " +
      "AND resource_id = $2 AND action = 'approval.rejected'",
      [organizationId, rejectionRequest.id],
    );
    assert.equal(rejectionAudit.rowCount, 1, `${name} rejection must write one audit event`);
    assert.equal(rejectionAudit.rows[0].actor_type, "user");
    assert.equal(rejectionAudit.rows[0].actor_id, adminId);
    assert.equal(rejectionAudit.rows[0].action, "approval.rejected");
    assert.equal(
      await readConfiguration(pool, fixture),
      true,
      `${name} rejection must leave the previously approved configuration enabled`,
    );


    for (const failure of rscStreamFailures) {
      const classification = classifyRscStreamFailure({
        failure,
        failedRscRequests,
        successfulDocumentResponses,
      });
      if (classification.kind === "same-route-fallback") {
        ignoredDiagnostics.push(
          `${name} RSC stream on ${classification.requestPath} recovered through its same-route document fallback (${failure.message})`,
        );
      } else if (classification.kind === "superseded-navigation") {
        ignoredDiagnostics.push(
          `${name} RSC stream on ${classification.requestPath} was superseded by successful document navigation to ${classification.navigationPath} (${failure.message})`,
        );
      } else {
        pageErrors.push(
          `Unrecovered ${name} RSC stream failure (${failure.message}, page at error ${failure.pagePath}, correlated request ${classification.requestPath ?? "none"}, delta ${classification.correlationDeltaMs ?? "n/a"}ms, ${classification.reason})`,
        );
      }
    }
    assert.deepEqual(pageErrors, [], `${name} browser errors: ${pageErrors.join("; ")}`);
    if (ignoredDiagnostics.length > 0) {
      console.log(`${name}: ignored ${ignoredDiagnostics.length} narrowly scoped Next.js development-server diagnostic(s)`);
    }
    console.log(`${name}: submit, requester cancellation, replacement submission, independent approval, independent rejection and persisted configuration outcomes passed`);
  } finally {
    await pool.end();
    await browser.close();
  }
}

async function cleanupQuery(pool, description, sql, values) {
  try {
    await pool.query(sql, values);
  } catch (error) {
    console.error(`QA-008 cleanup failed (${description}):`, error);
    cleanupErrors.push(description);
  }
}

async function cleanupSharedFixtures() {
  if (!organizationId && !ownerId && !adminId) return;
  const pool = new Pool({ connectionString: databaseUrl, max: 1, connectionTimeoutMillis: 5_000 });
  try {
    if (organizationId) {
      await cleanupQuery(pool, "audit events", "DELETE FROM public.audit_event WHERE organization_id = $1", [organizationId]);
      await cleanupQuery(pool, "approval decisions",
        "DELETE FROM public.approval_decision WHERE approval_request_id IN (SELECT id FROM public.approval_request WHERE organization_id = $1)",
        [organizationId]);
      await cleanupQuery(pool, "approval requests", "DELETE FROM public.approval_request WHERE organization_id = $1", [organizationId]);
      await cleanupQuery(pool, "approval delegations", "DELETE FROM public.approval_delegation WHERE organization_id = $1", [organizationId]);
      await cleanupQuery(pool, "approval policy", "DELETE FROM public.approval_policy WHERE organization_id = $1", [organizationId]);
      await cleanupQuery(pool, "environment configs",
        "DELETE FROM public.flag_environment_config WHERE project_id IN (SELECT id FROM public.project WHERE organization_id = $1)",
        [organizationId]);
      await cleanupQuery(pool, "feature flags",
        "DELETE FROM public.feature_flag WHERE project_id IN (SELECT id FROM public.project WHERE organization_id = $1)",
        [organizationId]);
      await cleanupQuery(pool, "environments",
        "DELETE FROM public.environment WHERE project_id IN (SELECT id FROM public.project WHERE organization_id = $1)",
        [organizationId]);
      await cleanupQuery(pool, "projects", "DELETE FROM public.project WHERE organization_id = $1", [organizationId]);
      await cleanupQuery(pool, "organization memberships", 'DELETE FROM auth.member WHERE "organizationId" = $1', [organizationId]);
      await cleanupQuery(pool, "organization", 'DELETE FROM auth.organization WHERE "id" = $1', [organizationId]);
    }
    const userIds = [ownerId, adminId].filter((id) => typeof id === "string");
    if (userIds.length > 0) {
      await cleanupQuery(pool, "shared user memberships",
        'DELETE FROM auth.member WHERE "userId" = ANY($1::text[])', [userIds]);
      await cleanupQuery(pool, "test users",
        'DELETE FROM auth."user" WHERE "id" = ANY($1::text[])', [userIds]);
    }
  } finally {
    await pool.end();
  }
  if (cleanupErrors.length > 0) {
    throw new Error(`QA-008 cleanup did not complete: ${cleanupErrors.join(", ")}`);
  }
}

let primaryError = null;
try {
  for (const engine of engines) await runEngine(engine.name, engine.browserType);
} catch (error) {
  primaryError = error;
}

try {
  await cleanupSharedFixtures();
} catch (cleanupError) {
  if (primaryError) {
    console.error("QA-008 cleanup also failed while preserving the original test failure:", cleanupError);
  } else {
    primaryError = cleanupError;
  }
}

if (primaryError) throw primaryError;
console.log("Cross-browser approval request lifecycle passed in Chromium, Firefox and WebKit.");
