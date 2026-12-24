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

const expectedPlaywrightVersion = "1.65.2";
const baseUrl = new URL(process.env.MULTI_BROWSER_BASE_URL ?? "http://127.0.0.1:4317");
const apiOrigin = new URL(process.env.FEATURE_FLAGS_API_URL ?? "http://127.0.0.1:4318");
const databaseUrl = process.env.DATABASE_URL;

for (const [name, url] of [["web", baseUrl], ["API", apiOrigin]]) {
  assert.equal(url.protocol, "http:", name + " smoke origin must use local HTTP");
  assert.ok(["127.0.0.1", "localhost", "::1"].includes(url.hostname), name + " origin must be loopback");
  assert.equal(url.username, "");
  assert.equal(url.password, "");
  assert.equal(url.search, "");
  assert.equal(url.hash, "");
}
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

// Register one owner/admin pair and create one tenant through the UI. Reuse
// that tenant in fresh browser contexts so each engine tests the same
// owner/admin boundary without repeated registration or org lifecycle churn.
const password = "Cross-Browser-Policy-E2E-Password-123";
const accountSuffix = randomUUID();
const ownerEmail = "qa-policy-owner-" + accountSuffix + "@example.test";
const adminEmail = "qa-policy-admin-" + accountSuffix + "@example.test";
const organizationSuffix = randomUUID();
const organizationName = "Policy Boundary " + organizationSuffix.slice(0, 8);
const organizationSlug = "policy-boundary-" + organizationSuffix.slice(0, 12);
const sharedUserIds = [];
let ownerId = null;
let adminId = null;
let accountsRegistered = false;
let organizationId = null;

function knownWebKitDiagnostic(message) {
  const prefix = "/" + baseUrl.host + "/";
  const suffix = " due to access control checks.";
  if (!message.startsWith(prefix) || !message.endsWith(suffix)) return false;
  const resource = message.slice(prefix.length, -suffix.length);
  return resource === "__nextjs_original-stack-frames" ||
    resource.startsWith("profile?_rsc=") ||
    resource.startsWith("organizations?_rsc=") ||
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
  assert.match(await page.locator("body").innerText(), /If your registration was accepted/);
}

async function signIn(page, email) {
  const signInUrl = new URL("/sign-in?callbackURL=%2Fprofile", baseUrl).toString();
  const profileUrl = new URL("/profile", baseUrl).toString();
  await page.goto(signInUrl, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("load");

  async function fillAndSubmit() {
    // Wait for the React auth client before clicking its delegated submit handler.
    await page.locator('form.auth-form[data-hydrated="true"]').waitFor({
      state: "visible",
      timeout: 15_000,
    });
    await page.locator('input[name="email"]').waitFor({ state: "visible" });
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    await page.locator('form button[type="submit"]').click();

    // Distinguish an activated React submission from a native form navigation.
    return page.waitForFunction((address) => {
      const body = document.body?.textContent ?? "";
      if (window.location.pathname === "/profile") return "profile-navigation";
      if (body.includes(address) && window.location.pathname === "/profile") return "profile";
      if (document.querySelector('.auth-error[role="alert"]')?.textContent?.trim()) return "error";
      const submit = document.querySelector("button.auth-submit");
      if (submit?.disabled && submit.textContent?.includes("Please wait")) return "pending";
      return null;
    }, email, { timeout: 5_000 }).catch(() => null);
  }

  let submitState = await fillAndSubmit();
  if (!submitState && new URL(page.url()).pathname === "/sign-in") {
    // Retry once from a fresh document if the first click preceded React hydration.
    await page.goto(signInUrl, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load");
    submitState = await fillAndSubmit();
  }
  assert.ok(
    submitState,
    "Sign-in form submit handler did not activate for " + email + "; page remained at " + page.url(),
  );

  let clientNavigationError = null;
  try {
    // Require both the expected route and authenticated identity, not pathname alone.
    await page.waitForFunction((address) => {
      const body = document.body?.textContent ?? "";
      if (window.location.pathname === "/profile" && body.includes(address)) return true;
      return window.location.pathname === "/sign-in" &&
        Boolean(document.querySelector('.auth-error[role="alert"]')?.textContent?.trim());
    }, email, { timeout: 15_000 });
  } catch (error) {
    clientNavigationError = error;
  }

  if (clientNavigationError) {
    // WebKit may retain a valid session while a Next.js client transition stalls.
    // Verify the session with a full browser navigation to the protected page.
    // Do not wait for networkidle here: the Next.js development server can keep
    // network activity open. The authenticated-profile probe above is bounded,
    // and the following full-document navigation verifies the session cookie.
    const browserProfileText = (await page.locator("body").textContent().catch(() => "")) ?? "";
    if (new URL(page.url()).pathname !== "/profile" || !browserProfileText.includes(email)) {
      await page.goto(profileUrl, { waitUntil: "domcontentloaded" });
    }
  }

  if (new URL(page.url()).pathname === "/sign-in") {
    const signInError = await page.locator('.auth-error[role="alert"]').textContent().catch(() => null);
    const pageText = ((await page.locator("body").textContent().catch(() => "")) ?? "")
      .replace(/\s+/g, " ")
      .slice(0, 500);
    throw new Error(
      "Sign-in did not reach the authenticated profile for " + email +
      "; returned to " + page.url() + ". " +
      (signInError?.trim() || "No form error was rendered. Page text: " + pageText),
    );
  }

  assert.equal(
    new URL(page.url()).pathname,
    "/profile",
    "Sign-in must reach the authenticated profile for " + email + "; landed on " + page.url(),
  );
  await page.getByText(email, { exact: false }).waitFor({ state: "visible", timeout: 60_000 });
}

async function activateOrganization(page, expectedName) {
  await page.goto(new URL("/organizations", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  const organizationCard = page.locator(".organization-card").filter({
    has: page.getByRole("heading", { name: expectedName, exact: true }),
  });
  await organizationCard.waitFor({ state: "visible", timeout: 60_000 });

  // Creating an organization selects it for its owner. Fresh sessions may
  // have no active organization, so switch only when this exact card is not active.
  const activeBadge = organizationCard.locator(".organization-active");
  let organizationRefresh = null;
  if (!(await activeBadge.isVisible().catch(() => false))) {
    const switchButton = organizationCard.locator(".organization-switch");
    await switchButton.waitFor({ state: "visible", timeout: 60_000 });
    // Register before clicking so the route refresh cannot race the listener.
    organizationRefresh = waitForOrganizationRouteRefresh(page, baseUrl);
    await switchButton.click();
  }

  await activeBadge.waitFor({ state: "visible", timeout: 60_000 });
  if (organizationRefresh) {
    const refreshResponse = await organizationRefresh;
    assert.ok(refreshResponse.ok(), expectedName + " organization route refresh must succeed");
  }
  await waitForActiveOrganizationSession(page, organizationId);
}

async function waitForOwnerPolicy(pool, expectedPolicy) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const result = await pool.query(
      "SELECT required_approvals, request_expiry_days, approval_delegation_enabled " +
      "FROM public.approval_policy WHERE organization_id = $1",
      [organizationId],
    );
    if (result.rowCount === 1 &&
        result.rows[0].required_approvals === expectedPolicy.required_approvals &&
        result.rows[0].request_expiry_days === expectedPolicy.request_expiry_days &&
        result.rows[0].approval_delegation_enabled === expectedPolicy.approval_delegation_enabled) {
      return result.rows[0];
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Owner policy update did not persist the values rendered by the form");
}

async function cleanupQuery(pool, description, sql, values) {
  try {
    await pool.query(sql, values);
  } catch (error) {
    console.error("QA-007 cleanup failed (" + description + "):", error);
  }
}

async function ensureAccounts(pool, page) {
  if (accountsRegistered) return;

  await register(page, "Cross-browser Policy Owner", ownerEmail);
  const ownerResult = await pool.query(
    'SELECT "id" FROM auth."user" WHERE "email" = $1 LIMIT 1',
    [ownerEmail],
  );
  assert.equal(ownerResult.rowCount, 1, "Owner test account was not persisted");
  ownerId = ownerResult.rows[0].id;
  sharedUserIds.push(ownerId);
  await verifyAccountEmail({
    baseUrl, email: ownerEmail, userId: ownerId,
    secret: process.env.BETTER_AUTH_SECRET,
  });

  await register(page, "Cross-browser Policy Admin", adminEmail);
  const adminResult = await pool.query(
    'SELECT "id" FROM auth."user" WHERE "email" = $1 LIMIT 1',
    [adminEmail],
  );
  assert.equal(adminResult.rowCount, 1, "Admin test account was not persisted");
  adminId = adminResult.rows[0].id;
  sharedUserIds.push(adminId);
  await verifyAccountEmail({
    baseUrl, email: adminEmail, userId: adminId,
    secret: process.env.BETTER_AUTH_SECRET,
  });
  accountsRegistered = true;
}

async function ensureOrganization(pool, page) {
  if (organizationId) return;

  await page.goto(new URL("/organizations", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.locator(".organization-create form").waitFor({ state: "visible" });
  await page.locator('input[autocomplete="organization"]').fill(organizationName);
  await page.locator('input[autocomplete="off"]').fill(organizationSlug);
  await page.locator(".organization-create form button[type=\"submit\"]").click();
  // Poll the canonical organization API until the newly created tenant is
  // persisted. The returned record also proves the ID belongs to this name.
  const persistedOrganizationHandle = await page.waitForFunction(
    async (expectedName) => {
      try {
        const response = await fetch("/api/organizations", { credentials: "include" });
        if (!response.ok) return false;
        const organizations = await response.json();
        const organization = organizations.find((item) => item?.name === expectedName);
        if (typeof organization?.id !== "string" || organization.id.trim().length === 0) {
          return false;
        }
        return { id: organization.id, name: organization.name };
      } catch {
        return false;
      }
    },
    organizationName,
    { timeout: 60_000, polling: 250 },
  );
  const persistedOrganization = await persistedOrganizationHandle.jsonValue();
  assert.equal(persistedOrganization.name, organizationName,
    "the persisted organization response must match the requested name");
  organizationId = persistedOrganization.id;
  assert.ok(typeof organizationId === "string" && organizationId.trim().length > 0,
    "Owner-created organization must have a non-empty persisted ID");

  await pool.query(
    'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") ' +
      "VALUES ($1, $2, $3, $4, NOW())",
    [randomUUID(), organizationId, adminId, "admin"],
  );
}

async function runEngine(name, browserType) {
  const browser = await browserType.launch({ headless: true });
  const pool = new Pool({ connectionString: databaseUrl, max: 2, connectionTimeoutMillis: 5_000 });
  const pageErrors = [];
  const ignoredDiagnostics = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.on("pageerror", (error) => {
      if (name === "WebKit" && knownWebKitDiagnostic(error.message)) {
        ignoredDiagnostics.push(error.message);
      } else {
        pageErrors.push(error.message);
      }
    });

    await ensureAccounts(pool, page);
    await signIn(page, ownerEmail);
    await ensureOrganization(pool, page);
    await activateOrganization(page, organizationName);

    await page.goto(new URL("/dashboard/approvals", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    // The policy checkbox is controlled by React state; do not interact with
    // the server-rendered input until the client event handlers are hydrated.
    await page.waitForLoadState("networkidle");
    await page.locator(".dashboard-approval-policy").waitFor({ state: "visible", timeout: 60_000 });
    await page.locator(".dashboard-approval-policy-form").waitFor({ state: "visible" });

    // Use the supported minimum quorum (one separate admin vote) and advance
    // the expiry value from the rendered form rather than assuming a default.
    const approvalsSelect = page.locator('select[name="requiredApprovals"]');
    await approvalsSelect.selectOption("1");
    const expiryInput = page.locator('input[name="requestExpiryDays"]');
    const currentExpiryDays = Number(await expiryInput.inputValue());
    assert.ok(Number.isInteger(currentExpiryDays) && currentExpiryDays >= 1 && currentExpiryDays <= 30,
      name + " owner form must render a valid expiry window");
    const nextExpiryDays = currentExpiryDays === 30 ? 29 : currentExpiryDays + 1;
    await expiryInput.fill(String(nextExpiryDays));
    await page.locator('input[aria-label="Allow approval delegation"]').check();

    const expectedPolicy = {
      required_approvals: 1,
      request_expiry_days: nextExpiryDays,
      approval_delegation_enabled: true,
    };
    await page.locator(".dashboard-approval-policy-form button[type=\"submit\"]").click();
    // Wait for the server action response before navigating away. The DB commit
    // may become visible before Next.js finishes its streamed action response.
    await page.getByText(/Approval policy saved\./).waitFor({ state: "visible", timeout: 30_000 });
    await waitForOwnerPolicy(pool, expectedPolicy);

    await page.goto(new URL("/profile", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    // The sign-out control is a client component; wait for hydration before clicking.
    await page.waitForLoadState("networkidle");
    await page.locator("button.auth-submit").waitFor({ state: "visible" });
    await page.locator("button.auth-submit").click();
    await page.waitForURL(
      (url) => url.pathname === "/sign-in",
      { timeout: 60_000, waitUntil: "domcontentloaded" },
    );
    await signIn(page, adminEmail);
    await activateOrganization(page, organizationName);

    await page.goto(new URL("/dashboard/approvals", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => {
      const text = document.body?.innerText ?? "";
      return text.includes("Approval requests") &&
        text.includes("Approval delegations") &&
        text.includes("Approval inbox");
    }, undefined, { timeout: 60_000 });

    const adminControls = await page.evaluate(() => ({
      policyPanel: document.querySelector(".dashboard-approval-policy") !== null,
      policyForm: document.querySelector(".dashboard-approval-policy-form") !== null,
      delegationToggle: document.querySelector('input[aria-label="Allow approval delegation"]') !== null,
      allowedDelegationInput: document.querySelector('input[name="delegateEmail"]') !== null,
    }));
    assert.equal(adminControls.policyPanel, false, name + " admin must not receive the owner-only policy panel");
    assert.equal(adminControls.policyForm, false, name + " admin must not receive the owner-only policy form");
    assert.equal(adminControls.delegationToggle, false, name + " admin must not receive the owner-only policy toggle");
    assert.equal(adminControls.allowedDelegationInput, true, name + " admin should retain allowed delegation controls");

    const tokenResult = await page.evaluate(async () => {
      const response = await fetch("/api/auth/token", {
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      const payload = await response.json().catch(() => null);
      return { status: response.status, token: payload?.token ?? null };
    });
    assert.equal(tokenResult.status, 200, name + " admin session should issue a Better Auth JWT");
    assert.equal(typeof tokenResult.token, "string", name + " JWT response must contain a token");
    assert.ok(tokenResult.token.length > 0);

    const policyUrl = new URL(
      "/organizations/" + encodeURIComponent(organizationId) + "/approval-requests/policy",
      apiOrigin,
    );
    const authHeaders = {
      Accept: "application/json",
      Authorization: "Bearer " + tokenResult.token,
    };
    const readResponse = await fetch(policyUrl, { headers: authHeaders, redirect: "error" });
    assert.equal(readResponse.status, 200, name + " admin should be allowed to read approval policy");

    const attemptedExpiryDays = expectedPolicy.request_expiry_days === 30
      ? expectedPolicy.request_expiry_days - 1
      : expectedPolicy.request_expiry_days + 1;
    const writeResponse = await fetch(policyUrl, {
      method: "PATCH",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ requestExpiryDays: attemptedExpiryDays }),
      redirect: "error",
    });
    assert.equal(writeResponse.status, 403, name + " admin policy PATCH must be denied by the API");

    const unchanged = await pool.query(
      "SELECT required_approvals, request_expiry_days, approval_delegation_enabled " +
      "FROM public.approval_policy WHERE organization_id = $1",
      [organizationId],
    );
    assert.equal(unchanged.rowCount, 1);
    assert.deepEqual(unchanged.rows[0], expectedPolicy,
      name + " forbidden admin request must not mutate the policy captured from the owner form");

    assert.deepEqual(pageErrors, [], name + " browser errors: " + pageErrors.join("; "));
    if (ignoredDiagnostics.length > 0) {
      console.log(name + ": ignored " + ignoredDiagnostics.length +
        " narrowly scoped Next.js development-server diagnostic(s)");
    }
    console.log(name + ": owner controls, admin UI denial, allowed read, API 403 and unchanged policy passed");
  } finally {
    await pool.end();
    await browser.close();
  }
}

async function cleanupSharedFixtures() {
  const pool = new Pool({ connectionString: databaseUrl, max: 1, connectionTimeoutMillis: 5_000 });
  try {
    if (organizationId) {
      await cleanupQuery(pool, "audit events", "DELETE FROM public.audit_event WHERE organization_id = $1", [organizationId]);
      await cleanupQuery(pool, "approval policy", "DELETE FROM public.approval_policy WHERE organization_id = $1", [organizationId]);
      await cleanupQuery(pool, "organization membership", 'DELETE FROM auth.member WHERE "organizationId" = $1', [organizationId]);
      await cleanupQuery(pool, "organization", 'DELETE FROM auth.organization WHERE "id" = $1', [organizationId]);
    }
    if (sharedUserIds.length > 0) {
      await cleanupQuery(pool, "shared user memberships",
        'DELETE FROM auth.member WHERE "userId" = ANY($1::text[])', [sharedUserIds]);
      await cleanupQuery(pool, "shared test users",
        'DELETE FROM auth."user" WHERE "id" = ANY($1::text[])', [sharedUserIds]);
    }
  } finally {
    await pool.end();
  }
}

try {
  for (const engine of engines) await runEngine(engine.name, engine.browserType);
} finally {
  await cleanupSharedFixtures();
}
console.log("Cross-browser approval-policy role boundary passed in Chromium, Firefox and WebKit.");
