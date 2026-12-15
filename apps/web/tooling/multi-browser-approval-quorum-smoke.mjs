import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { realpath, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { Pool } from "pg";
import { verifyAccountEmail } from "./email-verification-fixture.mjs";

import {
  waitForPolicyFormHydration,
  waitForPolicyFormValues,
  waitForPolicySaveResult,
} from "./approval-test-helpers.mjs";

const expectedPlaywrightVersion = "1.65.2";
const baseUrl = new URL(process.env.MULTI_BROWSER_BASE_URL ?? "http://127.0.0.1:4317");
const databaseUrl = process.env.DATABASE_URL;

assert.equal(baseUrl.protocol, "http:", "Approval quorum smoke must use local HTTP");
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

const password = "Cross-Browser-Quorum-E2E-Password-123";
let ownerEmail = "";
let firstAdminEmail = "";
let secondAdminEmail = "";
let delegateEmail = "";
let organizationName = "";
let organizationSlug = "";
let ownerId = null;
let firstAdminId = null;
let secondAdminId = null;
let delegateId = null;
let organizationId = null;
const cleanupErrors = [];

function configureEngineFixture() {
  // Isolate voter identities per engine because approval inbox limits are principal-scoped.
  const suffix = randomUUID();
  ownerEmail = `qa-quorum-owner-${suffix}@example.test`;
  firstAdminEmail = `qa-quorum-admin-one-${suffix}@example.test`;
  secondAdminEmail = `qa-quorum-admin-two-${suffix}@example.test`;
  delegateEmail = `qa-quorum-delegate-${suffix}@example.test`;
  organizationName = `Approval Quorum ${suffix.slice(0, 8)}`;
  organizationSlug = `approval-quorum-${suffix.slice(0, 12)}`;
  ownerId = null;
  firstAdminId = null;
  secondAdminId = null;
  delegateId = null;
  organizationId = null;
  cleanupErrors.length = 0;
}

function knownWebKitDiagnostic(message) {
  // WebKit can surface a failed Turbopack dev HMR-client chunk as a page error
  // during a long-lived dev-server session; application-route chunk failures remain fatal.
  if (
    message.startsWith("ChunkLoadError: Failed to load chunk /_next/static/chunks/%5Bturbopack%5D_browser_dev_hmr-client_hmr-client_ts_") &&
    message.includes(" from module [turbopack]/browser/dev/hmr-client/hmr-client.ts")
  ) return true;

  const prefix = `/${baseUrl.host}/`;
  const suffix = " due to access control checks.";
  if (!message.startsWith(prefix) || !message.endsWith(suffix)) return false;
  const resource = message.slice(prefix.length, -suffix.length);
  return resource === "__nextjs_original-stack-frames" ||
    resource.startsWith("profile?_rsc=") ||
    resource.startsWith("organizations?_rsc=") ||
    resource.startsWith("dashboard?_rsc=") ||
    resource.startsWith("dashboard/approvals?_rsc=") ||
    // Registration redirects can trigger a WebKit-only RSC diagnostic before
    // the same URL completes as a full document navigation. Keep this exception
    // limited to the explicit registered confirmation route.
    resource.startsWith("sign-in?registered=1&_rsc=");
}

async function waitForRegistrationState(page, { waitUntilSettled = false, timeoutMs }) {
  return page.waitForFunction((waitForSettlement) => {
    const url = new URL(window.location.href);
    const status = document.querySelector('[role="status"]')?.textContent?.trim() ?? "";
    if (
      url.pathname === "/sign-in" &&
      url.searchParams.get("registered") === "1" &&
      status.includes("If your registration was accepted")
    ) return "registered";

    const error = document.querySelector('.auth-error[role="alert"]')?.textContent?.trim();
    if (error) return "error:" + error;

    const submit = document.querySelector("button.auth-submit");
    if (submit?.disabled && submit.textContent?.includes("Please wait")) {
      return waitForSettlement ? null : "pending";
    }
    return waitForSettlement ? "settled" : null;
  }, waitUntilSettled, { timeout: timeoutMs })
    .then((handle) => handle.jsonValue())
    .catch(() => null);
}

async function register({
  pool,
  page,
  displayName,
  email,
  authResponses,
  authRequestFailures,
}) {
  const confirmationUrl = new URL("/sign-in?registered=1", baseUrl).toString();

  async function submitRegistration() {
    await page.goto(new URL("/sign-up", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle");
    await page.locator('input[name="confirmPassword"]').waitFor({ state: "visible" });
    await page.locator('input[name="name"]').fill(displayName);
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    await page.locator('input[name="confirmPassword"]').fill(password);
    await page.locator('form button[type="submit"]').click();

    // The sign-up form uses a client-side router.replace. Wait for the hydrated
    // success state rather than requiring a document navigation that WebKit may
    // not emit when its RSC transition stalls.
    return waitForRegistrationState(page, { timeoutMs: 10_000 });
  }

  async function waitForPendingRegistration() {
    return waitForRegistrationState(page, { waitUntilSettled: true, timeoutMs: 30_000 });
  }

  // This direct query is deliberately isolated: the smoke runs against disposable
  // CI PostgreSQL and needs an authoritative account-exists check when the public
  // sign-up flow succeeds but WebKit fails to complete its client-side transition.
  async function waitForPersistedAccount() {
    let databaseReadError = null;
    const result = await waitForCondition({
      read: async () => {
        try {
          const query = await pool.query(
            'SELECT "id" FROM auth."user" WHERE "email" = $1 LIMIT 1',
            [email],
          );
          return query.rows[0]?.id ?? null;
        } catch (error) {
          databaseReadError = error;
          throw error;
        }
      },
      isSatisfied: (id) => typeof id === "string",
      timeoutMs: 5_000,
      pollIntervalMs: 250,
      timeoutMessage: () => "Registration did not persist the expected account for " + email,
    }).catch((error) => {
      if (databaseReadError) throw databaseReadError;
      return null;
    });
    return result;
  }

  async function verifyConfirmationPage() {
    const confirmationStatus = page.getByRole("status").filter({
      hasText: "If your registration was accepted",
    });
    const currentUrl = new URL(page.url());
    const alreadyOnConfirmationRoute =
      currentUrl.pathname === "/sign-in" &&
      currentUrl.searchParams.get("registered") === "1";

    // WebKit may complete the pending Next.js fallback navigation after the
    // account has appeared in PostgreSQL. Prefer that in-flight navigation
    // rather than issuing a competing page.goto to the same URL.
    if (alreadyOnConfirmationRoute) {
      try {
        await confirmationStatus.waitFor({ state: "visible", timeout: 5_000 });
        return;
      } catch {
        // The client transition did not render the confirmation state; use a
        // full document navigation only after giving that transition time to settle.
      }
    }

    try {
      await page.goto(confirmationUrl, { waitUntil: "domcontentloaded" });
    } catch (error) {
      // Playwright reports this when the application's fallback navigation
      // wins the race. That navigation targets the confirmation URL too, so
      // wait for its resulting status instead of treating it as a test failure.
      if (!String(error?.message ?? error).includes("interrupted by another navigation")) {
        throw error;
      }
    }

    await confirmationStatus.waitFor({ state: "visible", timeout: 15_000 });
  }

  let submissionState = await submitRegistration();
  let pendingSubmissionTimedOut = false;
  if (submissionState === "pending") {
    submissionState = await waitForPendingRegistration();
    pendingSubmissionTimedOut = submissionState === null;
  }
  if (submissionState === "registered") {
    await page.getByRole("status").filter({
      hasText: "If your registration was accepted",
    }).waitFor({ state: "visible", timeout: 15_000 });
    return;
  }

  let persistedUserId = await waitForPersistedAccount();
  if (persistedUserId) {
    console.warn(
      "Registration persisted for " + email +
      " but the client confirmation transition did not settle; verifying the confirmation page with a full navigation.",
    );
    await verifyConfirmationPage();
    return;
  }

  if (pendingSubmissionTimedOut) {
    throw new Error(
      "Registration remained pending for " + email +
      "; refusing to retry an unresolved submission. Auth responses: " +
      JSON.stringify(authResponses) + "; request failures: " +
      JSON.stringify(authRequestFailures),
    );
  }

  if (typeof submissionState === "string" && submissionState.startsWith("error:")) {
    throw new Error(
      "Registration form returned an error for " + email + ": " +
      submissionState.slice("error:".length) + ". Auth responses: " +
      JSON.stringify(authResponses) + "; request failures: " +
      JSON.stringify(authRequestFailures),
    );
  }

  // A visible but not yet hydrated form can miss the React submit handler in
  // WebKit. Retry once from a fresh document only after confirming no account
  // was persisted by the first attempt.
  console.warn(
    "Registration did not persist on the first WebKit/browser attempt for " + email +
    "; reloading the sign-up document once. Current page: " + page.url(),
  );
  submissionState = await submitRegistration();
  if (submissionState === "pending") {
    submissionState = await waitForPendingRegistration();
    pendingSubmissionTimedOut = submissionState === null;
  }
  if (submissionState === "registered") {
    await page.getByRole("status").filter({
      hasText: "If your registration was accepted",
    }).waitFor({ state: "visible", timeout: 15_000 });
    return;
  }

  persistedUserId = await waitForPersistedAccount();
  if (persistedUserId) {
    console.warn(
      "Registration persisted for " + email +
      " after the document retry; verifying the confirmation page with a full navigation.",
    );
    await verifyConfirmationPage();
    return;
  }

  if (pendingSubmissionTimedOut) {
    throw new Error(
      "Registration remained pending for " + email +
      "; refusing to retry an unresolved submission. Auth responses: " +
      JSON.stringify(authResponses) + "; request failures: " +
      JSON.stringify(authRequestFailures),
    );
  }

  const errorMessage = typeof submissionState === "string" && submissionState.startsWith("error:")
    ? submissionState.slice("error:".length)
    : "No success or form error state was rendered";
  const pageText = ((await page.locator("body").textContent().catch(() => "")) ?? "")
    .replace(/\s+/g, " ")
    .slice(0, 1_000);
  throw new Error(
    "Registration did not persist for " + email + " after one document retry. " +
    errorMessage + "; page URL: " + page.url() + "; page text: " + pageText +
    "; auth responses: " + JSON.stringify(authResponses) +
    "; request failures: " + JSON.stringify(authRequestFailures),
  );
}

async function readUserId(pool, email, description) {
  const result = await pool.query('SELECT "id" FROM auth."user" WHERE "email" = $1 LIMIT 1', [email]);
  assert.equal(result.rowCount, 1, description + " account was not persisted");
  return result.rows[0].id;
}

async function signIn(page, email) {
  const signInUrl = new URL("/sign-in?callbackURL=%2Fprofile", baseUrl).toString();
  const profileUrl = new URL("/profile", baseUrl).toString();
  await page.goto(signInUrl, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("load");

  async function fillAndSubmit() {
    // A load event only confirms document resources; wait for the React auth
    // client to hydrate before sending a click through the delegated handler.
    await page.locator('form.auth-form[data-hydrated="true"]').waitFor({
      state: "visible",
      timeout: 15_000,
    });
    await page.locator('input[name="email"]').waitFor({ state: "visible" });
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    await page.locator('form button[type="submit"]').click();

    // The React handler sets pending=true before issuing the Better Auth request.
    // A visible-but-not-yet-hydrated form can otherwise perform a native GET submit
    // and silently return to /sign-in in WebKit.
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
    // Retry once after a fresh document load when the first click did not reach
    // the hydrated React submit handler. This is a test-harness recovery only.
    await page.goto(signInUrl, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load");
    submitState = await fillAndSubmit();
  }
  assert.ok(submitState,
    "Sign-in form submit handler did not activate for " + email +
    "; page remained at " + page.url());

  let clientNavigationError = null;
  try {
    // Checking pathname alone can observe Next's history update before its RSC
    // navigation has completed; wait for the authenticated identity as well.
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
    // A failed Next.js RSC fetch can leave WebKit on the sign-in document even
    // after Better Auth has issued a valid session cookie. Let remaining work
    // settle, then verify the session through a full document navigation.
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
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

  assert.equal(new URL(page.url()).pathname, "/profile",
    "Sign-in must reach the authenticated profile for " + email + "; landed on " + page.url());
  await page.getByText(email, { exact: false }).waitFor({ state: "visible", timeout: 60_000 });
}

async function signOut(page, email) {
  await page.goto(new URL("/profile", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.getByText(email, { exact: false }).waitFor({ state: "visible", timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  await page.locator("button.auth-submit").waitFor({ state: "visible", timeout: 30_000 });
  await page.locator("button.auth-submit").click();
  await page.waitForURL((url) => url.pathname === "/sign-in", { timeout: 60_000, waitUntil: "domcontentloaded" });
}

async function ensureAccounts({ pool, page, authResponses, authRequestFailures }) {
  const context = { pool, page, authResponses, authRequestFailures };
  await register({ ...context, displayName: "Cross-browser Quorum Owner", email: ownerEmail });
  ownerId = await readUserId(pool, ownerEmail, "Owner");
  await verifyAccountEmail({
    baseUrl, email: ownerEmail, userId: ownerId,
    secret: process.env.BETTER_AUTH_SECRET,
  });
  await register({ ...context, displayName: "Cross-browser Quorum Admin One", email: firstAdminEmail });
  firstAdminId = await readUserId(pool, firstAdminEmail, "First admin");
  await verifyAccountEmail({
    baseUrl, email: firstAdminEmail, userId: firstAdminId,
    secret: process.env.BETTER_AUTH_SECRET,
  });
  await register({ ...context, displayName: "Cross-browser Quorum Admin Two", email: secondAdminEmail });
  secondAdminId = await readUserId(pool, secondAdminEmail, "Second admin");
  await verifyAccountEmail({
    baseUrl, email: secondAdminEmail, userId: secondAdminId,
    secret: process.env.BETTER_AUTH_SECRET,
  });
  await register({ ...context, displayName: "Cross-browser Quorum Delegate Member", email: delegateEmail });
  delegateId = await readUserId(pool, delegateEmail, "Delegate member");
  await verifyAccountEmail({
    baseUrl, email: delegateEmail, userId: delegateId,
    secret: process.env.BETTER_AUTH_SECRET,
  });
}

async function ensureOrganization(pool) {
  organizationId = randomUUID();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW())',
      [organizationId, organizationName, organizationSlug],
    );
    await client.query(
      'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") ' +
      "VALUES ($1, $2, $3, 'owner', NOW()), ($4, $2, $5, 'admin', NOW()), " +
      "($6, $2, $7, 'admin', NOW()), ($8, $2, $9, 'member', NOW())",
      [randomUUID(), organizationId, ownerId, randomUUID(), firstAdminId, randomUUID(), secondAdminId, randomUUID(), delegateId],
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
  // The switch is client-controlled; wait for hydration before using it in Firefox/WebKit.
  await page.waitForLoadState("load");
  const card = page.locator(".organization-card").filter({
    has: page.getByRole("heading", { name: organizationName, exact: true }),
  });
  await card.waitFor({ state: "visible", timeout: 60_000 });
  const activeBadge = card.locator(".organization-active");
  if (!(await activeBadge.isVisible().catch(() => false))) {
    await card.locator(".organization-switch").click();
    await page.getByText("Active organization updated.", { exact: true }).waitFor({
      state: "visible",
      timeout: 30_000,
    });
  }
  await activeBadge.waitFor({ state: "visible", timeout: 60_000 });
  // setActive triggers router.refresh(); let its RSC navigation settle before the next full navigation.
  await page.waitForLoadState("networkidle");
}

async function waitForPolicy(pool, expectedRequiredApprovals, expectedDelegationEnabled = false) {
  return waitForCondition({
    read: async () => {
      const result = await pool.query(
        "SELECT required_approvals, approval_delegation_enabled FROM public.approval_policy WHERE organization_id = $1",
        [organizationId],
      );
      return result.rows[0] ?? null;
    },
    isSatisfied: (latest) =>
      latest?.required_approvals === expectedRequiredApprovals &&
      latest?.approval_delegation_enabled === expectedDelegationEnabled,
    timeoutMs: 30_000,
    pollIntervalMs: 250,
    timeoutMessage: (latest) =>
      "Owner approval policy did not persist quorum " + expectedRequiredApprovals +
      " with delegation " + expectedDelegationEnabled + "; last observed " +
      (latest ? JSON.stringify(latest) : "missing"),
  });
}

async function waitForOwnerPolicyForm(page) {
  const policyForm = page.locator(".dashboard-approval-policy-form");
  try {
    await policyForm.waitFor({ state: "visible", timeout: 30_000 });
    return policyForm;
  } catch (firstError) {
    const firstPageText = (await page.locator("body").innerText().catch(() => ""))
      .replace(/\s+/g, " ")
      .slice(0, 1_000);
    console.warn(
      "Owner approval policy form was absent after navigation to " + page.url() +
      "; retrying once with a full server navigation. Page text: " + firstPageText,
    );
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load");
    try {
      await policyForm.waitFor({ state: "visible", timeout: 30_000 });
      return policyForm;
    } catch (retryError) {
      const finalPageText = (await page.locator("body").innerText().catch(() => ""))
        .replace(/\s+/g, " ")
        .slice(0, 1_000);
      throw new Error(
        "Owner approval policy form remained absent after one full reload at " +
        page.url() + ". Page text: " + finalPageText,
        { cause: retryError ?? firstError },
      );
    }
  }
}

async function saveQuorumPolicy(pool, page, requiredApprovals) {
  await page.goto(new URL("/dashboard/approvals", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("load");
  const policyForm = await waitForOwnerPolicyForm(page);
  await waitForPolicyFormHydration(page);
  const requestExpiryDays = Number(await policyForm.locator('input[name="requestExpiryDays"]').inputValue());
  assert.ok(Number.isInteger(requestExpiryDays) && requestExpiryDays >= 1 && requestExpiryDays <= 30,
    "approval policy form must render an expiry window from one through thirty days");
  await policyForm.locator('select[name="requiredApprovals"]').selectOption(String(requiredApprovals));
  const delegationToggle = policyForm.locator('input[aria-label="Allow approval delegation"]');
  await delegationToggle.waitFor({ state: "visible", timeout: 30_000 });
  // Policy restoration always returns delegation opt-in to its default disabled state.
  if (await delegationToggle.isChecked()) await delegationToggle.uncheck();
  await waitForPolicyFormValues(page, {
    requiredApprovals,
    requestExpiryDays,
    delegationEnabled: false,
  });
  await policyForm.locator('button[type="submit"]').click();
  await waitForPolicySaveResult(page, {
    requiredApprovals,
    requestExpiryDays,
    delegationEnabled: false,
  });
  await waitForPolicy(pool, requiredApprovals);
}

async function saveDelegatedQuorumPolicy(pool, page, requiredApprovals) {
  await page.goto(new URL("/dashboard/approvals", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("load");
  const policyForm = await waitForOwnerPolicyForm(page);
  await waitForPolicyFormHydration(page);
  const requestExpiryDays = Number(await policyForm.locator('input[name="requestExpiryDays"]').inputValue());
  assert.ok(Number.isInteger(requestExpiryDays) && requestExpiryDays >= 1 && requestExpiryDays <= 30,
    "approval policy form must render an expiry window from one through thirty days");
  await policyForm.locator('select[name="requiredApprovals"]').selectOption(String(requiredApprovals));
  const delegationToggle = policyForm.locator('input[aria-label="Allow approval delegation"]');
  await delegationToggle.waitFor({ state: "visible", timeout: 30_000 });
  if (!(await delegationToggle.isChecked())) await delegationToggle.check();
  await waitForPolicyFormValues(page, {
    requiredApprovals,
    requestExpiryDays,
    delegationEnabled: true,
  });
  await policyForm.locator('button[type="submit"]').click();
  await waitForPolicySaveResult(page, {
    requiredApprovals,
    requestExpiryDays,
    delegationEnabled: true,
  });
  await waitForPolicy(pool, requiredApprovals, true);
}

async function createDelegationForMember(page, pool) {
  const requestStarted = await pool.query("SELECT clock_timestamp() AS started_at");
  const delegationSection = page.locator(".dashboard-approval-delegations");
  const createForm = delegationSection.locator(".dashboard-approval-delegation-create form");
  await createForm.locator('input[name="delegateEmail"]').fill(delegateEmail);
  await createForm.locator('input[name="durationDays"]').fill("7");
  await createForm.locator('button[type="submit"]').click();
  await delegationSection.locator('[role="status"]').filter({
    hasText: "Delegation request sent. It becomes active only after the selected member accepts.",
  }).waitFor({ state: "visible", timeout: 60_000 });
  const delegation = await waitForCondition({
    read: async () => {
      const result = await pool.query(
        "SELECT id, status, duration_days, delegator_subject, delegate_subject, accepted_at " +
        "FROM public.approval_delegation WHERE organization_id = $1 " +
        "AND delegator_subject = $2 AND delegate_subject = $3 AND created_at >= $4 " +
        "ORDER BY created_at DESC, id DESC LIMIT 1",
        [organizationId, ownerId, delegateId, requestStarted.rows[0].started_at],
      );
      return result.rows[0] ?? null;
    },
    isSatisfied: (latest) => latest?.status === "pending",
    timeoutMs: 30_000,
    pollIntervalMs: 250,
    timeoutMessage: (latest) =>
      "Owner-created delegation did not become visible as pending for " + ownerId +
      " -> " + delegateId + " (last observed: " + (latest?.status ?? "missing") + ")",
  });
  assert.equal(delegation.duration_days, 7);
  assert.equal(delegation.delegator_subject, ownerId);
  assert.equal(delegation.delegate_subject, delegateId);
  return delegation;
}

async function seedFixture(pool, engineName) {
  const fixture = {
    projectId: randomUUID(),
    environmentId: randomUUID(),
    flagId: randomUUID(),
    projectName: `Quorum ${engineName} ${randomUUID().slice(0, 6)}`,
    projectSlug: `qa013-${engineName.toLowerCase()}-${randomUUID().slice(0, 8)}`,
    environmentName: "Production",
    environmentKey: "production",
    flagKey: `qa013-${engineName.toLowerCase()}-${randomUUID().slice(0, 8)}`,
  };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "INSERT INTO public.project (id, organization_id, name, slug, updated_at) VALUES ($1, $2, $3, $4, NOW())",
      [fixture.projectId, organizationId, fixture.projectName, fixture.projectSlug],
    );
    await client.query(
      "INSERT INTO public.environment (id, project_id, name, key, updated_at) VALUES ($1, $2, $3, $4, NOW())",
      [fixture.environmentId, fixture.projectId, fixture.environmentName, fixture.environmentKey],
    );
    await client.query(
      "INSERT INTO public.feature_flag (id, project_id, key, name, updated_at) VALUES ($1, $2, $3, $4, NOW())",
      [fixture.flagId, fixture.projectId, fixture.flagKey, "Cross-browser approval quorum flag"],
    );
    await client.query(
      "INSERT INTO public.flag_environment_config " +
      "(id, project_id, flag_id, environment_id, enabled, rollout_percentage, targeting, updated_at) " +
      "VALUES ($1, $2, $3, $4, TRUE, 100, $5::jsonb, NOW())",
      [randomUUID(), fixture.projectId, fixture.flagId, fixture.environmentId, JSON.stringify({ rules: [], segments: [] })],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
  return fixture;
}

async function readRequest(pool, fixture) {
  const result = await pool.query(
    "SELECT id, requested_by, decided_by, decided_at, expires_at, expired_at, status, required_approvals, requested_state " +
    "FROM public.approval_request " +
    "WHERE organization_id = $1 AND project_id = $2 AND flag_id = $3 AND environment_id = $4 " +
    "ORDER BY created_at DESC, id DESC LIMIT 1",
    [organizationId, fixture.projectId, fixture.flagId, fixture.environmentId],
  );
  assert.equal(result.rowCount, 1, "Expected one quorum approval request");
  return result.rows[0];
}

async function waitForCondition({ read, isSatisfied, timeoutMs, pollIntervalMs, timeoutMessage }) {
  const deadline = Date.now() + timeoutMs;
  let latest;
  let latestReadError;
  while (Date.now() < deadline) {
    try {
      latest = await read();
      latestReadError = undefined;
    } catch (error) {
      // Retry transient database-read failures within the same bounded polling window.
      latestReadError = error;
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      continue;
    }
    if (isSatisfied(latest)) return latest;
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }
  const timeoutError = new Error(timeoutMessage(latest));
  if (latestReadError) timeoutError.cause = latestReadError;
  throw timeoutError;
}

async function waitForRequestPastCreationGrace(pool, requestId, timeoutMs = 30_000) {
  await waitForCondition({
    read: () => pool.query(
      "SELECT id FROM public.approval_request " +
      "WHERE id = $1 AND status = 'pending' " +
      // PostgreSQL clock_timestamp() uses the wall clock rather than transaction-start time.
      "AND created_at + INTERVAL '5 seconds' <= clock_timestamp()",
      [requestId],
    ),
    isSatisfied: (result) => result.rowCount === 1,
    timeoutMs,
    pollIntervalMs: 250,
    timeoutMessage: () => "Approval request did not pass its five-second creation grace period",
  });
}

async function waitForRequestStatus(pool, fixture, expectedStatus, timeoutMs = 120_000) {
  return waitForCondition({
    read: () => readRequest(pool, fixture),
    isSatisfied: (latest) => latest?.status === expectedStatus,
    timeoutMs,
    pollIntervalMs: 500,
    timeoutMessage: (latest) =>
      "Approval request did not transition to " + expectedStatus + " within " + timeoutMs +
      "ms; last status was " + (latest?.status ?? "missing"),
  });
}

async function readConfiguration(pool, fixture) {
  const result = await pool.query(
    "SELECT enabled FROM public.flag_environment_config WHERE flag_id = $1 AND environment_id = $2",
    [fixture.flagId, fixture.environmentId],
  );
  assert.equal(result.rowCount, 1, "Expected one flag/environment configuration");
  return result.rows[0].enabled;
}

async function readSnapshot(pool, requestId) {
  const result = await pool.query(
    "SELECT approver_subject, source FROM public.approval_request_approver " +
    "WHERE approval_request_id = $1 ORDER BY approver_subject",
    [requestId],
  );
  return result.rows;
}

async function readDecisions(pool, requestId) {
  const result = await pool.query(
    "SELECT actor_id, decision FROM public.approval_decision " +
    "WHERE approval_request_id = $1 ORDER BY actor_id",
    [requestId],
  );
  return result.rows;
}

function approvalCard(page, fixture, status) {
  return page.locator(".dashboard-approval-card")
    .filter({ hasText: fixture.flagId.slice(0, 8) })
    .filter({ has: page.getByText(status, { exact: true }) });
}

async function waitForDelegatedGrant(pool, delegationId, expectedStatus) {
  return waitForCondition({
    read: async () => {
      const result = await pool.query(
        `SELECT id, status, accepted_at, revoked_at, expired_at, expires_at FROM public.approval_delegation WHERE id = $1 AND organization_id = $2`,
        [delegationId, organizationId],
      );
      return result.rows[0] ?? null;
    },
    isSatisfied: (latest) => latest?.status === expectedStatus,
    timeoutMs: 30_000,
    pollIntervalMs: 250,
    timeoutMessage: (latest) =>
      "Approval delegation " + delegationId + " did not reach " + expectedStatus +
      " (last observed: " + (latest?.status ?? "missing") + ")",
  });
}

async function assertDelegationAudit(pool, delegationId, action, actorId) {
  const result = await pool.query(
    "SELECT actor_type, actor_id, action FROM public.audit_event " +
    "WHERE organization_id = $1 AND resource_type = 'approval_delegation' " +
    "AND resource_id = $2 AND action = $3 AND actor_type = 'user'",
    [organizationId, delegationId, action],
  );
  assert.ok(result.rowCount >= 1, "Expected at least one " + action + " audit event");
  for (const event of result.rows) {
    assert.equal(event.action, action);
    assert.equal(event.actor_type, "user");
    assert.equal(event.actor_id, actorId);
  }
}

async function cleanupQuery(pool, description, sql, values) {
  try {
    await pool.query(sql, values);
  } catch (error) {
    cleanupErrors.push(description);
    console.error("QA-013 cleanup failed (" + description + "):", error);
  }
}

async function cleanupSharedFixtures() {
  const pool = new Pool({ connectionString: databaseUrl, max: 1, connectionTimeoutMillis: 5_000 });
  try {
    if (!organizationId) {
      const found = await pool.query('SELECT "id" FROM auth.organization WHERE "slug" = $1 LIMIT 1', [organizationSlug]);
      organizationId = found.rows[0]?.id ?? null;
    }
    if (organizationId) {
      await cleanupQuery(pool, "audit events", "DELETE FROM public.audit_event WHERE organization_id = $1", [organizationId]);
      await cleanupQuery(pool, "approval decisions",
        "DELETE FROM public.approval_decision WHERE approval_request_id IN (SELECT id FROM public.approval_request WHERE organization_id = $1)",
        [organizationId]);
      await cleanupQuery(pool, "approver snapshots",
        "DELETE FROM public.approval_request_approver WHERE approval_request_id IN (SELECT id FROM public.approval_request WHERE organization_id = $1)",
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
    const ids = [];
    for (const email of [ownerEmail, firstAdminEmail, secondAdminEmail, delegateEmail]) {
      const user = await pool.query('SELECT "id" FROM auth."user" WHERE "email" = $1 LIMIT 1', [email]);
      if (user.rows[0]?.id) ids.push(user.rows[0].id);
    }
    if (ids.length > 0) {
      await cleanupQuery(pool, "remaining user memberships",
        'DELETE FROM auth.member WHERE "userId" = ANY($1::text[])', [ids]);
      await cleanupQuery(pool, "test accounts",
        'DELETE FROM auth."user" WHERE "id" = ANY($1::text[])', [ids]);
    }
  } finally {
    await pool.end();
  }
  if (cleanupErrors.length > 0) {
    throw new Error("QA-013 cleanup did not complete: " + cleanupErrors.join(", "));
  }
}

async function runEngine(name, browserType) {
  const browser = await browserType.launch({ headless: true });
  const pool = new Pool({ connectionString: databaseUrl, max: 2, connectionTimeoutMillis: 5_000 });
  const pageErrors = [];
  const ignoredDiagnostics = [];
  const authResponses = [];
  const authRequestFailures = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.on("pageerror", (error) => {
      if (name === "WebKit" && knownWebKitDiagnostic(error.message)) {
        ignoredDiagnostics.push(error.message);
      } else {
        pageErrors.push(error.message);
        console.error(`${name}: uncaught browser error: ${error.message}`);
      }
    });
    page.on("console", (message) => {
      if (message.type() === "error") {
        console.error(`${name}: browser console error: ${message.text()}`);
      }
    });
    page.on("response", (response) => {
      if (response.url().includes("/api/auth/")) {
        authResponses.push(response.status() + " " + response.request().method() + " " + response.url());
      }
    });
    page.on("requestfailed", (request) => {
      if (request.url().includes("/api/auth/")) {
        authRequestFailures.push(
          request.method() + " " + request.url() + ": " +
          (request.failure()?.errorText ?? "unknown failure"),
        );
      }
    });

    await ensureAccounts({ pool, page, authResponses, authRequestFailures });
    await ensureOrganization(pool);
    await signIn(page, ownerEmail);
    await activateOrganization(page);

    async function openAsForQA016(currentEmail, email, path = "/dashboard/approvals?status=all") {
      if (currentEmail !== email) {
        await signOut(page, currentEmail);
        await signIn(page, email);
      }
      await activateOrganization(page);
      await page.goto(new URL(path, baseUrl).toString(), { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("load");
    }

    await saveQuorumPolicy(pool, page, 2);
    const fixture = await seedFixture(pool, name);
    const dashboardPath = "/dashboard?projectId=" + encodeURIComponent(fixture.projectId);
    await page.goto(new URL(dashboardPath, baseUrl).toString(), { waitUntil: "domcontentloaded" });
    const disableButton = page.getByRole("button", {
      name: `Request disable for ${fixture.flagKey} in ${fixture.environmentName}`,
      exact: true,
    });
    await disableButton.waitFor({ state: "visible", timeout: 60_000 });
    await disableButton.click();
    await page.locator(".dashboard-config-request [role=status]").filter({
      hasText: /^Change request submitted\./,
    }).waitFor({ state: "visible", timeout: 60_000 });

    const submitted = await readRequest(pool, fixture);
    assert.equal(submitted.status, "pending");
    assert.equal(submitted.requested_by, ownerId);
    assert.equal(submitted.required_approvals, 2);
    assert.equal(submitted.requested_state.enabled, false);
    assert.equal(submitted.decided_by, null);
    assert.equal(submitted.decided_at, null);
    assert.equal(await readConfiguration(pool, fixture), true,
      name + " proposed disable must not apply before reaching quorum");
    const snapshot = await readSnapshot(pool, submitted.id);
    assert.equal(snapshot.length, 2, name + " request must snapshot both eligible admin voters");
    assert.deepEqual(new Set(snapshot.map((row) => row.approver_subject)), new Set([firstAdminId, secondAdminId]));
    assert.ok(snapshot.every((row) => row.source === "direct"));

    await signOut(page, ownerEmail);
    await signIn(page, firstAdminEmail);
    await activateOrganization(page);
    await page.goto(new URL("/dashboard/approvals?status=all", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    let card = approvalCard(page, fixture, "Pending");
    await card.waitFor({ state: "visible", timeout: 60_000 });
    await card.getByText("0 of 2 required approvals", { exact: true }).waitFor({ state: "visible" });
    await card.getByRole("button", { name: "Approve", exact: true }).click();
    await page.waitForURL((url) =>
      url.pathname === "/dashboard/approvals" &&
      url.searchParams.get("status") === "all" &&
      url.searchParams.get("notice") === "decision-recorded",
    { timeout: 60_000, waitUntil: "domcontentloaded" });
    card = approvalCard(page, fixture, "Pending");
    await card.getByText("1 of 2 required approvals", { exact: true }).waitFor({ state: "visible", timeout: 60_000 });

    const afterFirstVote = await readRequest(pool, fixture);
    assert.equal(afterFirstVote.status, "pending");
    assert.equal(afterFirstVote.required_approvals, 2);
    assert.equal(afterFirstVote.decided_by, null);
    assert.equal(afterFirstVote.decided_at, null);
    assert.deepEqual(await readDecisions(pool, submitted.id), [{ actor_id: firstAdminId, decision: "approved" }]);
    assert.equal(await readConfiguration(pool, fixture), true,
      name + " one of two votes must leave the existing configuration enabled");

    await signOut(page, firstAdminEmail);
    await signIn(page, ownerEmail);
    await activateOrganization(page);
    await saveQuorumPolicy(pool, page, 1);
    const afterPolicyChange = await readRequest(pool, fixture);
    assert.equal(afterPolicyChange.status, "pending");
    assert.equal(afterPolicyChange.required_approvals, 2,
      name + " existing request must retain its original two-vote quorum after the owner lowers future policy");
    assert.deepEqual(await readSnapshot(pool, submitted.id), snapshot,
      name + " existing voter snapshot must remain unchanged after policy update");
    assert.deepEqual(await readDecisions(pool, submitted.id), [{ actor_id: firstAdminId, decision: "approved" }]);
    assert.equal(await readConfiguration(pool, fixture), true);

    await openAsForQA016(ownerEmail, secondAdminEmail);
    card = approvalCard(page, fixture, "Pending");
    await card.waitFor({ state: "visible", timeout: 60_000 });
    await card.getByText("1 of 2 required approvals", { exact: true }).waitFor({ state: "visible" });
    await card.getByRole("button", { name: "Approve", exact: true }).click();
    await page.waitForURL((url) =>
      url.pathname === "/dashboard/approvals" &&
      url.searchParams.get("status") === "all" &&
      url.searchParams.get("notice") === "decision-recorded",
    { timeout: 60_000, waitUntil: "domcontentloaded" });

    const completedCard = approvalCard(page, fixture, "Approved");
    await completedCard.waitFor({ state: "visible", timeout: 60_000 });
    await completedCard.getByText("2 of 2 required approvals", { exact: true }).waitFor({ state: "visible" });
    await completedCard.getByText("Decided", { exact: true }).waitFor({ state: "visible" });
    assert.equal(await completedCard.getByRole("button", { name: "Approve", exact: true }).count(), 0);
    assert.equal(await completedCard.getByRole("button", { name: "Reject", exact: true }).count(), 0);
    assert.equal(await completedCard.getByRole("button", { name: "Cancel request", exact: true }).count(), 0);

    const completed = await readRequest(pool, fixture);
    assert.equal(completed.id, submitted.id);
    assert.equal(completed.status, "approved");
    assert.equal(completed.required_approvals, 2);
    assert.equal(completed.decided_by, secondAdminId,
      name + " final quorum voter must be recorded as the deciding admin");
    assert.equal(completed.decided_at instanceof Date, true);
    const decisions = await readDecisions(pool, submitted.id);
    assert.equal(decisions.length, 2, name + " request must have exactly two persisted votes");
    assert.deepEqual(new Set(decisions.map((row) => row.actor_id)), new Set([firstAdminId, secondAdminId]));
    assert.ok(decisions.every((row) => row.decision === "approved"));
    const voteAudits = await pool.query(
      "SELECT actor_id, action FROM public.audit_event " +
      "WHERE organization_id = $1 AND resource_type = 'approval_request' " +
      "AND resource_id = $2 AND action = 'approval.vote_recorded' ORDER BY actor_id",
      [organizationId, submitted.id],
    );
    assert.equal(voteAudits.rowCount, 2);
    assert.deepEqual(new Set(voteAudits.rows.map((row) => row.actor_id)), new Set([firstAdminId, secondAdminId]));
    const completionAudit = await pool.query(
      "SELECT actor_type, actor_id, action FROM public.audit_event " +
      "WHERE organization_id = $1 AND resource_type = 'approval_request' " +
      "AND resource_id = $2 AND action = 'approval.approved'",
      [organizationId, submitted.id],
    );
    assert.equal(completionAudit.rowCount, 1);
    assert.equal(completionAudit.rows[0].actor_type, "user");
    assert.equal(completionAudit.rows[0].actor_id, secondAdminId);
    assert.equal(await readConfiguration(pool, fixture), false,
      name + " configuration must change only after the second distinct admin vote");

    // QA-014: let the actual API scheduler expire a due request after its first vote.
    await openAsForQA016(secondAdminEmail, ownerEmail);
    await saveQuorumPolicy(pool, page, 2);
    const expiryFixture = await seedFixture(pool, name.toLowerCase() + "-expiry");
    const expiryDashboardPath = "/dashboard?projectId=" + encodeURIComponent(expiryFixture.projectId);
    await page.goto(new URL(expiryDashboardPath, baseUrl).toString(), { waitUntil: "domcontentloaded" });
    const expiryDisableButton = page.getByRole("button", {
      name: "Request disable for " + expiryFixture.flagKey + " in " + expiryFixture.environmentName,
      exact: true,
    });
    await expiryDisableButton.waitFor({ state: "visible", timeout: 60_000 });
    await expiryDisableButton.click();
    await page.locator(".dashboard-config-request [role=status]").filter({
      hasText: /^Change request submitted\./,
    }).waitFor({ state: "visible", timeout: 60_000 });

    const expirySubmitted = await readRequest(pool, expiryFixture);
    assert.equal(expirySubmitted.status, "pending");
    assert.equal(expirySubmitted.requested_by, ownerId);
    assert.equal(expirySubmitted.required_approvals, 2);
    assert.equal(expirySubmitted.requested_state.enabled, false);
    assert.equal(expirySubmitted.decided_by, null);
    assert.equal(expirySubmitted.decided_at, null);
    assert.ok(expirySubmitted.expires_at instanceof Date);
    const initialDeadline = await pool.query(
      "SELECT expires_at > clock_timestamp() AS is_future FROM public.approval_request " +
      "WHERE id = $1 AND organization_id = $2",
      [expirySubmitted.id, organizationId],
    );
    assert.equal(initialDeadline.rowCount, 1);
    assert.equal(initialDeadline.rows[0].is_future, true,
      name + " new approval request must initially have a future deadline according to PostgreSQL");
    const expirySnapshot = await readSnapshot(pool, expirySubmitted.id);
    assert.equal(expirySnapshot.length, 2);
    assert.deepEqual(new Set(expirySnapshot.map((row) => row.approver_subject)), new Set([firstAdminId, secondAdminId]));
    assert.equal(await readConfiguration(pool, expiryFixture), true,
      name + " proposed disable must not apply before its quorum is complete");

    await signOut(page, ownerEmail);
    await signIn(page, firstAdminEmail);
    await activateOrganization(page);
    await page.goto(new URL("/dashboard/approvals?status=all", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    let expiryCard = approvalCard(page, expiryFixture, "Pending");
    await expiryCard.waitFor({ state: "visible", timeout: 60_000 });
    await expiryCard.getByText("0 of 2 required approvals", { exact: true }).waitFor({ state: "visible" });
    await expiryCard.getByRole("button", { name: "Approve", exact: true }).click();
    await page.waitForURL((url) =>
      url.pathname === "/dashboard/approvals" &&
      url.searchParams.get("status") === "all" &&
      url.searchParams.get("notice") === "decision-recorded",
    { timeout: 60_000, waitUntil: "domcontentloaded" });
    expiryCard = approvalCard(page, expiryFixture, "Pending");
    await expiryCard.getByText("1 of 2 required approvals", { exact: true }).waitFor({ state: "visible", timeout: 60_000 });
    assert.deepEqual(await readDecisions(pool, expirySubmitted.id), [
      { actor_id: firstAdminId, decision: "approved" },
    ]);
    assert.equal(await readConfiguration(pool, expiryFixture), true,
      name + " one recorded approval must leave the enabled configuration unchanged");

    await waitForRequestPastCreationGrace(pool, expirySubmitted.id);
    // Test-only: accelerate this disposable CI request's deadline; the real API scheduler performs the expiry transition.
    const dueExpiry = await pool.query(
      "UPDATE public.approval_request SET expires_at = created_at + INTERVAL '5 seconds' " +
      "WHERE id = $1 AND organization_id = $2 AND status = 'pending' " +
      "AND created_at + INTERVAL '5 seconds' <= clock_timestamp() RETURNING id",
      [expirySubmitted.id, organizationId],
    );
    assert.equal(dueExpiry.rowCount, 1, name + " disposable CI request must be made due while still pending");
    const expired = await waitForRequestStatus(pool, expiryFixture, "expired");
    assert.equal(expired.id, expirySubmitted.id);
    assert.equal(expired.status, "expired");
    assert.ok(expired.expires_at instanceof Date);
    assert.ok(expired.expired_at instanceof Date);
    assert.equal(expired.decided_by, null);
    assert.equal(expired.decided_at, null);

    await page.goto(new URL("/dashboard/approvals?status=expired", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    const expiredFilter = page.getByRole("link", { name: "Expired", exact: true });
    await expiredFilter.waitFor({ state: "visible" });
    assert.equal(await expiredFilter.getAttribute("aria-current"), "page");
    expiryCard = approvalCard(page, expiryFixture, "Expired");
    await expiryCard.waitFor({ state: "visible", timeout: 60_000 });
    await expiryCard.locator(".dashboard-approval-card-heading")
      .getByText("Expired", { exact: true }).waitFor({ state: "visible" });
    await expiryCard.getByText("1 of 2 required approvals", { exact: true }).waitFor({ state: "visible" });
    await expiryCard.getByText(/This request expired before a decision/).waitFor({ state: "visible" });
    assert.equal(await expiryCard.getByRole("button", { name: "Approve", exact: true }).count(), 0);
    assert.equal(await expiryCard.getByRole("button", { name: "Reject", exact: true }).count(), 0);
    assert.equal(await expiryCard.getByRole("button", { name: "Cancel request", exact: true }).count(), 0);

    assert.deepEqual(await readSnapshot(pool, expirySubmitted.id), expirySnapshot,
      name + " expiry must preserve the original two-admin voter snapshot");
    assert.deepEqual(await readDecisions(pool, expirySubmitted.id), [
      { actor_id: firstAdminId, decision: "approved" },
    ], name + " expiry must retain the first admin vote");
    const expiryAudit = await pool.query(
      "SELECT actor_type, actor_id, action, before_state, after_state FROM public.audit_event " +
      "WHERE organization_id = $1 AND resource_type = 'approval_request' " +
      "AND resource_id = $2 AND action = 'approval.expired'",
      [organizationId, expirySubmitted.id],
    );
    assert.equal(expiryAudit.rowCount, 1, name + " expiry must write exactly one audit event");
    assert.equal(expiryAudit.rows[0].actor_type, "service");
    assert.equal(expiryAudit.rows[0].actor_id, "approval-expiry-sweeper");
    assert.equal(expiryAudit.rows[0].before_state.status, "pending");
    assert.equal(expiryAudit.rows[0].after_state.status, "expired");
    assert.equal(expiryAudit.rows[0].before_state.approvalsReceived, 1);
    assert.equal(expiryAudit.rows[0].after_state.approvalsReceived, 1);
    assert.equal(expiryAudit.rows[0].after_state.approvalsRequired, 2);
    assert.equal(await readConfiguration(pool, expiryFixture), true,
      name + " request expiry must never apply the proposed disable");

    // QA-015: exercise a delegated approval vote through the real dashboard in each browser engine.
    await signOut(page, firstAdminEmail);
    await signIn(page, ownerEmail);
    await activateOrganization(page);
    await saveDelegatedQuorumPolicy(pool, page, 2);
    const delegation = await createDelegationForMember(page, pool);
    await assertDelegationAudit(pool, delegation.id, "approval.delegation.created", ownerId);

    // QA-015 phase 1: create a request before the grant is accepted.
    // A request submitted while the grant is pending must not snapshot the delegate.
    const pendingDelegationFixture = await seedFixture(pool, name.toLowerCase() + "-pending-grant");
    await signOut(page, ownerEmail);
    await signIn(page, firstAdminEmail);
    await activateOrganization(page);
    const pendingGrantDashboardPath = "/dashboard?projectId=" + encodeURIComponent(pendingDelegationFixture.projectId);
    await page.goto(new URL(pendingGrantDashboardPath, baseUrl).toString(), { waitUntil: "domcontentloaded" });
    const pendingGrantDisableButton = page.getByRole("button", {
      name: "Request disable for " + pendingDelegationFixture.flagKey + " in " + pendingDelegationFixture.environmentName,
      exact: true,
    });
    await pendingGrantDisableButton.waitFor({ state: "visible", timeout: 60_000 });
    await pendingGrantDisableButton.click();
    await page.locator(".dashboard-config-request [role=status]").filter({
      hasText: /^Change request submitted\./,
    }).waitFor({ state: "visible", timeout: 60_000 });
    const pendingGrantRequest = await readRequest(pool, pendingDelegationFixture);
    assert.equal(pendingGrantRequest.status, "pending");
    assert.equal(pendingGrantRequest.requested_by, firstAdminId);
    assert.equal(pendingGrantRequest.required_approvals, 2);
    const pendingGrantSnapshot = await readSnapshot(pool, pendingGrantRequest.id);
    assert.deepEqual(new Set(pendingGrantSnapshot.map((row) => row.approver_subject)), new Set([ownerId, secondAdminId]),
      name + " an unaccepted delegation must not add the member to a new request snapshot");
    assert.ok(pendingGrantSnapshot.every((row) => row.source === "direct"));
    assert.equal(await readConfiguration(pool, pendingDelegationFixture), true);

    // QA-015 phase 2: inspect the delegate inbox before accepting the pending grant.
    await signOut(page, firstAdminEmail);
    await signIn(page, delegateEmail);
    await activateOrganization(page);
    await page.goto(new URL("/dashboard/approvals?status=all", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load");
    const pendingGrantCard = approvalCard(page, pendingDelegationFixture, "Pending");
    assert.equal(await pendingGrantCard.count(), 0,
      name + " a member with a pending, unaccepted grant must not see the approval request");

    const incomingDelegation = page.locator(".dashboard-approval-delegation-card")
      .filter({ has: page.getByText("Incoming delegation", { exact: true }) })
      .filter({ has: page.getByText("Pending acceptance", { exact: true }) });
    await incomingDelegation.waitFor({ state: "visible", timeout: 60_000 });
    assert.equal(await incomingDelegation.getByRole("button", { name: "Approve", exact: true }).count(), 0);
    assert.equal(await incomingDelegation.getByRole("button", { name: "Reject", exact: true }).count(), 0);
    await incomingDelegation.getByRole("button", { name: "Accept", exact: true }).click();
    await page.getByText(/Delegation accepted\./).waitFor({ state: "visible", timeout: 60_000 });
    const acceptedGrant = await waitForDelegatedGrant(pool, delegation.id, "active");
    assert.ok(acceptedGrant.accepted_at instanceof Date);
    await assertDelegationAudit(pool, delegation.id, "approval.delegation.accepted", delegateId);

    // Acceptance is forward-only: it must not retrofit the already-snapshotted pending request.
    await page.goto(new URL("/dashboard/approvals?status=all", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load");
    assert.equal(await pendingGrantCard.count(), 0,
      name + " accepting a grant must not retroactively add the member to an existing request");
    assert.deepEqual(await readSnapshot(pool, pendingGrantRequest.id), pendingGrantSnapshot);

    // QA-015 phase 3: create the delegated-vote request only after the grant is active.
    await signOut(page, delegateEmail);
    await signIn(page, ownerEmail);
    await activateOrganization(page);
    // seedFixture writes directly to the explicit organizationId; keep fixture creation
    // under the owner session so the setup actor is unambiguous in the browser journey.
    const delegatedFixture = await seedFixture(pool, name.toLowerCase() + "-delegated");
    await signOut(page, ownerEmail);
    await signIn(page, firstAdminEmail);
    await activateOrganization(page);
    const delegatedDashboardPath = "/dashboard?projectId=" + encodeURIComponent(delegatedFixture.projectId);
    await page.goto(new URL(delegatedDashboardPath, baseUrl).toString(), { waitUntil: "domcontentloaded" });
    const delegatedDisableButton = page.getByRole("button", {
      name: "Request disable for " + delegatedFixture.flagKey + " in " + delegatedFixture.environmentName,
      exact: true,
    });
    await delegatedDisableButton.waitFor({ state: "visible", timeout: 60_000 });
    await delegatedDisableButton.click();
    await page.locator(".dashboard-config-request [role=status]").filter({
      hasText: /^Change request submitted\./,
    }).waitFor({ state: "visible", timeout: 60_000 });

    const delegatedSubmitted = await readRequest(pool, delegatedFixture);
    assert.equal(delegatedSubmitted.status, "pending");
    assert.equal(delegatedSubmitted.requested_by, firstAdminId,
      name + " independent admin must submit the proposal so the grantor remains an eligible direct voter");
    assert.equal(delegatedSubmitted.required_approvals, 2);
    const delegatedSnapshotResult = await pool.query(
      "SELECT approver_subject, source, delegator_subject, delegation_id " +
      "FROM public.approval_request_approver WHERE approval_request_id = $1 ORDER BY approver_subject",
      [delegatedSubmitted.id],
    );
    const snapshotSubjects = new Set(delegatedSnapshotResult.rows.map((row) => row.approver_subject));
    assert.deepEqual(snapshotSubjects, new Set([ownerId, secondAdminId, delegateId]),
      name + " request must snapshot the expected direct and delegated approver identities, excluding its requester");
    assert.equal(snapshotSubjects.size, delegatedSnapshotResult.rows.length,
      name + " voter snapshot must not contain duplicate human subjects");
    const ownerSnapshot = delegatedSnapshotResult.rows.find((row) => row.approver_subject === ownerId);
    const secondAdminSnapshot = delegatedSnapshotResult.rows.find((row) => row.approver_subject === secondAdminId);
    const memberSnapshot = delegatedSnapshotResult.rows.find((row) => row.approver_subject === delegateId);
    assert.equal(ownerSnapshot?.source, "direct");
    assert.equal(secondAdminSnapshot?.source, "direct");
    assert.equal(memberSnapshot?.source, "delegated");
    assert.equal(memberSnapshot?.delegator_subject, ownerId);
    assert.equal(memberSnapshot?.delegation_id, delegation.id);
    assert.equal(await readConfiguration(pool, delegatedFixture), true,
      name + " proposed disable must remain unapplied before delegated quorum votes");

    await signOut(page, firstAdminEmail);
    await signIn(page, delegateEmail);
    await activateOrganization(page);
    await page.goto(new URL("/dashboard/approvals?status=all", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    let delegatedCard = approvalCard(page, delegatedFixture, "Pending");
    await delegatedCard.waitFor({ state: "visible", timeout: 60_000 });
    await delegatedCard.getByText("0 of 2 required approvals", { exact: true })
      .waitFor({ state: "visible", timeout: 60_000 });
    // QA-015 phase 3a: the accepted delegate records the first approval vote.
    await delegatedCard.getByRole("button", { name: "Approve", exact: true }).click();
    await page.waitForURL((url) =>
      url.pathname === "/dashboard/approvals" &&
      url.searchParams.get("status") === "all" &&
      url.searchParams.get("notice") === "decision-recorded",
    { timeout: 60_000, waitUntil: "domcontentloaded" });
    delegatedCard = approvalCard(page, delegatedFixture, "Pending");
    await delegatedCard.getByText("1 of 2 required approvals", { exact: true })
      .waitFor({ state: "visible", timeout: 60_000 });
    assert.equal(await readConfiguration(pool, delegatedFixture), true,
      name + " one delegated vote must leave the active configuration unchanged");
    const delegatedDecisionResult = await pool.query(
      "SELECT actor_id, decision, delegation_id, delegator_subject " +
      "FROM public.approval_decision WHERE approval_request_id = $1 AND actor_id = $2",
      [delegatedSubmitted.id, delegateId],
    );
    assert.equal(delegatedDecisionResult.rowCount, 1);
    assert.equal(delegatedDecisionResult.rows[0].decision, "approved");
    assert.equal(delegatedDecisionResult.rows[0].delegation_id, delegation.id);
    assert.equal(delegatedDecisionResult.rows[0].delegator_subject, ownerId);
    assert.deepEqual(await readDecisions(pool, delegatedSubmitted.id), [
      { actor_id: delegateId, decision: "approved" },
    ], name + " delegated vote must be recorded under the delegate's own human identity");


    await openAsForQA016(delegateEmail, ownerEmail);
    delegatedCard = approvalCard(page, delegatedFixture, "Pending");
    await delegatedCard.waitFor({ state: "visible", timeout: 60_000 });
    await delegatedCard.getByText("1 of 2 required approvals", { exact: true })
      .waitFor({ state: "visible", timeout: 60_000 });
    // QA-015 phase 3b: the grantor supplies the second, distinct quorum vote.
    await delegatedCard.getByRole("button", { name: "Approve", exact: true }).click();
    await page.waitForURL((url) =>
      url.pathname === "/dashboard/approvals" &&
      url.searchParams.get("status") === "all" &&
      url.searchParams.get("notice") === "decision-recorded",
    { timeout: 60_000, waitUntil: "domcontentloaded" });

    const delegatedApprovedCard = approvalCard(page, delegatedFixture, "Approved");
    await delegatedApprovedCard.waitFor({ state: "visible", timeout: 60_000 });
    await delegatedApprovedCard.getByText("2 of 2 required approvals", { exact: true }).waitFor({ state: "visible" });
    assert.equal(await delegatedApprovedCard.getByRole("button", { name: "Approve", exact: true }).count(), 0);
    assert.equal(await delegatedApprovedCard.getByRole("button", { name: "Reject", exact: true }).count(), 0);
    const delegatedCompleted = await readRequest(pool, delegatedFixture);
    assert.equal(delegatedCompleted.status, "approved");
    assert.equal(delegatedCompleted.decided_by, ownerId);
    assert.deepEqual(new Set((await readDecisions(pool, delegatedSubmitted.id)).map((row) => row.actor_id)),
      new Set([delegateId, ownerId]));
    const delegatedVoteAudit = await pool.query(
      "SELECT actor_type, actor_id, metadata->>'decisionSource' AS decision_source, " +
      "metadata->>'delegatorSubject' AS delegator_subject FROM public.audit_event " +
      "WHERE organization_id = $1 AND resource_type = 'approval_request' AND resource_id = $2 " +
      "AND action = 'approval.vote_recorded' AND actor_id = $3 ORDER BY id",
      [organizationId, delegatedSubmitted.id, delegateId],
    );
    assert.equal(delegatedVoteAudit.rowCount, 1);
    assert.equal(delegatedVoteAudit.rows[0].actor_type, "user");
    assert.equal(delegatedVoteAudit.rows[0].decision_source, "delegated");
    assert.equal(delegatedVoteAudit.rows[0].delegator_subject, ownerId);
    assert.equal(await readConfiguration(pool, delegatedFixture), false,
      name + " proposed disable must apply only after the delegate and distinct owner votes complete quorum");

    // QA-015 phase 4: restore opt-in so the per-engine fixture is ready for later scenarios.
    // Leave shared per-engine policy state at its default for any later scenarios.
    await saveQuorumPolicy(pool, page, 2);
    await waitForPolicy(pool, 2, false);

    // QA-016 phase 1: a new request captures the currently active delegate.
    await saveDelegatedQuorumPolicy(pool, page, 2);
    const revokedFixture = await seedFixture(pool, name.toLowerCase() + "-revoked-delegate");
    const revokedDashboardPath = "/dashboard?projectId=" + encodeURIComponent(revokedFixture.projectId);
    await openAsForQA016(ownerEmail, firstAdminEmail, revokedDashboardPath);
    const revokedDisableButton = page.getByRole("button", {
      name: "Request disable for " + revokedFixture.flagKey + " in " + revokedFixture.environmentName,
      exact: true,
    });
    await revokedDisableButton.waitFor({ state: "visible", timeout: 60_000 });
    await revokedDisableButton.click();
    await page.locator(".dashboard-config-request [role=status]").filter({
      hasText: /^Change request submitted\./,
    }).waitFor({ state: "visible", timeout: 60_000 });

    const revokedSubmitted = await readRequest(pool, revokedFixture);
    assert.equal(revokedSubmitted.status, "pending");
    assert.equal(revokedSubmitted.requested_by, firstAdminId);
    assert.equal(revokedSubmitted.required_approvals, 2);
    const revokedSnapshotResult = await pool.query(
      "SELECT approver_subject, source, delegation_id, delegator_subject " +
      "FROM public.approval_request_approver WHERE approval_request_id = $1 ORDER BY approver_subject",
      [revokedSubmitted.id],
    );
    const revokedSnapshotSubjects = new Set(revokedSnapshotResult.rows.map((row) => row.approver_subject));
    assert.deepEqual(revokedSnapshotSubjects, new Set([ownerId, secondAdminId, delegateId]),
      name + " revocation scenario must start with the direct and delegated approvers in its immutable snapshot");
    const revokedDelegateSnapshot = revokedSnapshotResult.rows.find((row) => row.approver_subject === delegateId);
    assert.equal(revokedDelegateSnapshot?.source, "delegated");
    assert.equal(revokedDelegateSnapshot?.delegation_id, delegation.id);
    assert.equal(revokedDelegateSnapshot?.delegator_subject, ownerId);
    const snapshotBeforeRevocation = revokedSnapshotResult.rows.map((row) => ({ ...row }));
    assert.equal(await readConfiguration(pool, revokedFixture), true,
      name + " revocation scenario must begin with the proposed disable unapplied");

    // QA-016 phase 2: the grantor revokes the active grant before the delegate casts a vote.
    await openAsForQA016(firstAdminEmail, ownerEmail);
    const activeOutgoing = page.locator(".dashboard-approval-delegation-card")
      .filter({ has: page.getByText("Outgoing delegation", { exact: true }) })
      .filter({ has: page.getByText("Active", { exact: true }) });
    await activeOutgoing.waitFor({ state: "visible", timeout: 60_000 });
    await activeOutgoing.getByRole("button", { name: "Revoke", exact: true }).click();
    const revocationConfirmation = activeOutgoing.locator(".dashboard-approval-delegation-confirmation");
    await revocationConfirmation.waitFor({ state: "visible", timeout: 30_000 });
    await revocationConfirmation.getByRole("button", { name: "Confirm revocation", exact: true }).click();
    const revokedOutgoing = page.locator(".dashboard-approval-delegation-card")
      .filter({ has: page.getByText(/Delegation revoked\./) });
    await revokedOutgoing.waitFor({ state: "visible", timeout: 60_000 });
    await revokedOutgoing.getByText("Revoked", { exact: true }).waitFor({ state: "visible", timeout: 30_000 });
    assert.equal(await revokedOutgoing.getByRole("button", { name: "Revoke", exact: true }).count(), 0);
    const revokedGrant = await waitForDelegatedGrant(pool, delegation.id, "revoked");
    assert.ok(revokedGrant.accepted_at instanceof Date);
    assert.ok(revokedGrant.revoked_at instanceof Date);
    const revokedGrantRow = await pool.query(
      "SELECT status, revoked_at, revoked_by FROM public.approval_delegation WHERE id = $1",
      [delegation.id],
    );
    assert.equal(revokedGrantRow.rowCount, 1);
    assert.equal(revokedGrantRow.rows[0].status, "revoked");
    assert.ok(revokedGrantRow.rows[0].revoked_at instanceof Date);
    assert.equal(revokedGrantRow.rows[0].revoked_by, ownerId);
    await assertDelegationAudit(pool, delegation.id, "approval.delegation.revoked", ownerId);

    // QA-017 phase 1: revocation must not erase or rewrite a delegated vote committed before revocation.
    const previouslyApprovedDelegatedRequest = await readRequest(pool, delegatedFixture);
    assert.equal(previouslyApprovedDelegatedRequest.status, "approved");
    assert.equal(previouslyApprovedDelegatedRequest.decided_by, ownerId);
    const committedRequestId = previouslyApprovedDelegatedRequest.id;
    assert.equal(committedRequestId, delegatedSubmitted.id,
      `${name} the earlier approved request must be the same request that captured the delegated vote`);
    const committedSnapshotAfterRevocation = await pool.query(
      "SELECT approver_subject, source, delegator_subject, delegation_id " +
      "FROM public.approval_request_approver WHERE approval_request_id = $1 ORDER BY approver_subject",
      [committedRequestId],
    );
    assert.deepStrictEqual(committedSnapshotAfterRevocation.rows, delegatedSnapshotResult.rows,
      `${name} revocation must preserve the earlier completed request's original voter snapshot`);
    const committedDecisionAfterRevocation = await pool.query(
      "SELECT actor_id, decision, delegation_id, delegator_subject FROM public.approval_decision " +
      "WHERE approval_request_id = $1 AND actor_id = $2",
      [committedRequestId, delegateId],
    );
    assert.deepStrictEqual(committedDecisionAfterRevocation.rows, delegatedDecisionResult.rows,
      `${name} revocation must not delete or rewrite the delegate's already-committed decision`);
    const committedDecisionsAfterRevocation = await readDecisions(pool, delegatedSubmitted.id);
    assert.equal(committedDecisionsAfterRevocation.length, 2);
    assert.deepEqual(
      new Set(committedDecisionsAfterRevocation.map((row) => row.actor_id)),
      new Set([delegateId, ownerId]),
    );
    assert.ok(committedDecisionsAfterRevocation.every((row) => row.decision === "approved"));
    const committedVoteAuditAfterRevocation = await pool.query(
      "SELECT actor_type, actor_id, metadata->>'decisionSource' AS decision_source, " +
      "metadata->>'delegatorSubject' AS delegator_subject FROM public.audit_event " +
      "WHERE organization_id = $1 AND resource_type = 'approval_request' AND resource_id = $2 " +
      "AND action = 'approval.vote_recorded' AND actor_id = $3 ORDER BY id",
      [organizationId, committedRequestId, delegateId],
    );
    assert.deepStrictEqual(committedVoteAuditAfterRevocation.rows, delegatedVoteAudit.rows,
      `${name} revocation must retain the original delegated-vote audit attribution`);
    assert.equal(await readConfiguration(pool, delegatedFixture), false,
      `${name} the QA-015 approved disable must remain applied (enabled=false) after revocation`);
    console.log(`${name}: revocation preserved the previously committed delegated vote, snapshot and audit`);

    // QA-016 phase 3: the snapshot remains visible, but the revoked delegate's uncast vote is denied.
    const snapshotAfterRevocation = await pool.query(
      "SELECT approver_subject, source, delegation_id, delegator_subject " +
      "FROM public.approval_request_approver WHERE approval_request_id = $1 ORDER BY approver_subject",
      [revokedSubmitted.id],
    );
    assert.deepEqual(snapshotAfterRevocation.rows, snapshotBeforeRevocation,
      name + " revoking a grant must not rewrite the pending request's original voter snapshot");
    await openAsForQA016(ownerEmail, delegateEmail);
    let revokedCard = approvalCard(page, revokedFixture, "Pending");
    await revokedCard.waitFor({ state: "visible", timeout: 60_000 });
    await revokedCard.getByText("0 of 2 required approvals", { exact: true })
      .waitFor({ state: "visible", timeout: 60_000 });
    await revokedCard.getByRole("button", { name: "Approve", exact: true }).click();
    await page.waitForURL((url) =>
      url.pathname === "/dashboard/approvals" &&
      url.searchParams.get("error") === "forbidden",
    { timeout: 60_000, waitUntil: "domcontentloaded" });
    await page.getByText("Your organization role cannot perform that approval action.", { exact: true })
      .waitFor({ state: "visible", timeout: 30_000 });
    const deniedRequest = await readRequest(pool, revokedFixture);
    assert.equal(deniedRequest.status, "pending",
      name + " a revoked delegated vote must not transition the approval request");
    assert.equal(await readDecisions(pool, revokedSubmitted.id).then((rows) => rows.length), 0,
      name + " a revoked delegated vote must not insert an approval decision");
    assert.equal(await readConfiguration(pool, revokedFixture), true,
      name + " a denied delegated vote must not apply the proposed configuration");
    const deniedVoteAudit = await pool.query(
      "SELECT id FROM public.audit_event WHERE organization_id = $1 " +
      "AND resource_type = 'approval_request' AND resource_id = $2 " +
      "AND action = 'approval.vote_recorded' AND actor_id = $3",
      [organizationId, revokedSubmitted.id, delegateId],
    );
    assert.equal(deniedVoteAudit.rowCount, 0,
      name + " a denied revoked-delegate attempt must not emit a vote-recorded audit event");

    // QA-016 phase 4: the two direct voters still satisfy the original quorum.
    await openAsForQA016(delegateEmail, ownerEmail);
    revokedCard = approvalCard(page, revokedFixture, "Pending");
    await revokedCard.waitFor({ state: "visible", timeout: 60_000 });
    await revokedCard.getByRole("button", { name: "Approve", exact: true }).click();
    await page.waitForURL((url) =>
      url.pathname === "/dashboard/approvals" &&
      url.searchParams.get("status") === "all" &&
      url.searchParams.get("notice") === "decision-recorded",
    { timeout: 60_000, waitUntil: "domcontentloaded" });
    revokedCard = approvalCard(page, revokedFixture, "Pending");
    await revokedCard.getByText("1 of 2 required approvals", { exact: true })
      .waitFor({ state: "visible", timeout: 60_000 });
    assert.deepEqual(await readDecisions(pool, revokedSubmitted.id), [
      { actor_id: ownerId, decision: "approved" },
    ], name + " the grantor must retain direct approval authority after revoking their delegation");
    assert.equal(await readConfiguration(pool, revokedFixture), true,
      name + " one direct vote must leave the two-vote request pending");

    await openAsForQA016(ownerEmail, secondAdminEmail);
    revokedCard = approvalCard(page, revokedFixture, "Pending");
    await revokedCard.waitFor({ state: "visible", timeout: 60_000 });
    await revokedCard.getByRole("button", { name: "Approve", exact: true }).click();
    await page.waitForURL((url) =>
      url.pathname === "/dashboard/approvals" &&
      url.searchParams.get("status") === "all" &&
      url.searchParams.get("notice") === "decision-recorded",
    { timeout: 60_000, waitUntil: "domcontentloaded" });
    const revokedApprovedCard = approvalCard(page, revokedFixture, "Approved");
    await revokedApprovedCard.waitFor({ state: "visible", timeout: 60_000 });
    await revokedApprovedCard.getByText("2 of 2 required approvals", { exact: true })
      .waitFor({ state: "visible", timeout: 60_000 });
    const revokedCompleted = await readRequest(pool, revokedFixture);
    assert.equal(revokedCompleted.status, "approved");
    assert.equal(revokedCompleted.decided_by, secondAdminId);
    const completedRevokedSnapshot = await pool.query(
      "SELECT approver_subject, source, delegation_id, delegator_subject " +
      "FROM public.approval_request_approver WHERE approval_request_id = $1 ORDER BY approver_subject",
      [revokedSubmitted.id],
    );
    assert.deepEqual(completedRevokedSnapshot.rows, snapshotBeforeRevocation,
      name + " completing quorum must preserve the original delegated voter snapshot");
    const revokedDecisions = await readDecisions(pool, revokedSubmitted.id);
    assert.equal(revokedDecisions.length, 2);
    assert.deepEqual(new Set(revokedDecisions.map((row) => row.actor_id)), new Set([ownerId, secondAdminId]));
    assert.equal(revokedDecisions.some((row) => row.actor_id === delegateId), false);
    assert.equal(await readConfiguration(pool, revokedFixture), false,
      name + " only the two distinct direct votes may complete quorum and apply the proposed disable");

    // QA-016 phase 5: disable opt-in again so each engine ends with the default policy.
    // saveQuorumPolicy idempotently unchecks the delegation toggle and waits for the persisted disabled value.
    await openAsForQA016(secondAdminEmail, ownerEmail);
    await saveQuorumPolicy(pool, page, 2);

    // QA-018 phase 1: an accepted grant expires after a pending request snapshots the delegate.
    await saveDelegatedQuorumPolicy(pool, page, 2);
    const expiryDelegation = await createDelegationForMember(page, pool);
    await assertDelegationAudit(pool, expiryDelegation.id, "approval.delegation.created", ownerId);

    await signOut(page, ownerEmail);
    await signIn(page, delegateEmail);
    await activateOrganization(page);
    await page.goto(new URL("/dashboard/approvals?status=all", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load");
    const pendingExpiryDelegation = page.locator(".dashboard-approval-delegation-card")
      .filter({ has: page.getByText("Incoming delegation", { exact: true }) })
      .filter({ has: page.getByText("Pending acceptance", { exact: true }) });
    await pendingExpiryDelegation.waitFor({ state: "visible", timeout: 60_000 });
    await pendingExpiryDelegation.getByRole("button", { name: "Accept", exact: true }).click();
    await page.getByText(/Delegation accepted\./).waitFor({ state: "visible", timeout: 60_000 });
    const acceptedExpiryDelegation = await waitForDelegatedGrant(pool, expiryDelegation.id, "active");
    assert.ok(acceptedExpiryDelegation.accepted_at instanceof Date);
    await assertDelegationAudit(pool, expiryDelegation.id, "approval.delegation.accepted", delegateId);

    await signOut(page, delegateEmail);
    await signIn(page, ownerEmail);
    await activateOrganization(page);
    const expiredVoteFixture = await seedFixture(pool, name.toLowerCase() + "-expired-delegation-vote");
    await signOut(page, ownerEmail);
    await signIn(page, firstAdminEmail);
    await activateOrganization(page);
    const expiredVoteDashboardPath = "/dashboard?projectId=" + encodeURIComponent(expiredVoteFixture.projectId);
    await page.goto(new URL(expiredVoteDashboardPath, baseUrl).toString(), { waitUntil: "domcontentloaded" });
    const expiredVoteDisableButton = page.getByRole("button", {
      name: "Request disable for " + expiredVoteFixture.flagKey + " in " + expiredVoteFixture.environmentName,
      exact: true,
    });
    await expiredVoteDisableButton.waitFor({ state: "visible", timeout: 60_000 });
    await expiredVoteDisableButton.click();
    await page.locator(".dashboard-config-request [role=status]").filter({
      hasText: /^Change request submitted\./,
    }).waitFor({ state: "visible", timeout: 60_000 });

    const expiredVoteSubmitted = await readRequest(pool, expiredVoteFixture);
    assert.equal(expiredVoteSubmitted.status, "pending");
    assert.equal(expiredVoteSubmitted.requested_by, firstAdminId);
    assert.equal(expiredVoteSubmitted.required_approvals, 2);
    const expiredVoteSnapshotResult = await pool.query(
      "SELECT approver_subject, source, delegator_subject, delegation_id " +
      "FROM public.approval_request_approver WHERE approval_request_id = $1 ORDER BY approver_subject",
      [expiredVoteSubmitted.id],
    );
    const expiredVoteSnapshot = expiredVoteSnapshotResult.rows.map((row) => ({ ...row }));
    assert.deepStrictEqual(
      new Set(expiredVoteSnapshot.map((row) => row.approver_subject)),
      new Set([ownerId, secondAdminId, delegateId]),
    );
    const expiredDelegateSnapshot = expiredVoteSnapshot.find((row) => row.approver_subject === delegateId);
    assert.equal(expiredDelegateSnapshot?.source, "delegated");
    assert.equal(expiredDelegateSnapshot?.delegator_subject, ownerId);
    assert.equal(expiredDelegateSnapshot?.delegation_id, expiryDelegation.id);
    assert.equal(await readConfiguration(pool, expiredVoteFixture), true,
      name + " request created with an accepted delegation must not apply the proposed disable");

    // Load the delegate's pending card before moving the grant deadline into the past.
    await signOut(page, firstAdminEmail);
    await signIn(page, delegateEmail);
    await activateOrganization(page);
    await page.goto(new URL("/dashboard/approvals?status=all", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load");
    const expiredDelegatedVoteCard = approvalCard(page, expiredVoteFixture, "Pending");
    await expiredDelegatedVoteCard.waitFor({ state: "visible", timeout: 60_000 });
    await expiredDelegatedVoteCard.getByText("0 of 2 required approvals", { exact: true })
      .waitFor({ state: "visible", timeout: 60_000 });
    await expiredDelegatedVoteCard.getByRole("button", { name: "Approve", exact: true }).waitFor({ state: "visible" });

    // Test-only: expire the accepted grant in disposable CI PostgreSQL while leaving its status active.
    const forcedDelegationExpiry = await pool.query(
      "UPDATE public.approval_delegation SET expires_at = created_at + INTERVAL '1 millisecond' " +
      "WHERE id = $1 AND organization_id = $2 AND status = 'active' " +
      "AND created_at + INTERVAL '1 millisecond' <= clock_timestamp() RETURNING expires_at",
      [expiryDelegation.id, organizationId],
    );
    assert.equal(forcedDelegationExpiry.rowCount, 1,
      name + " accepted disposable grant must be moved past its database-clock deadline");
    assert.ok(forcedDelegationExpiry.rows[0].expires_at instanceof Date);
    assert.ok(forcedDelegationExpiry.rows[0].expires_at.getTime() < Date.now());
    const activeButExpiredGrant = await pool.query(
      "SELECT status, expires_at <= clock_timestamp() AS deadline_due FROM public.approval_delegation " +
      "WHERE id = $1 AND organization_id = $2",
      [expiryDelegation.id, organizationId],
    );
    assert.equal(activeButExpiredGrant.rows[0]?.status, "active",
      name + " vote must be denied by the deadline check before the lazy status transition");
    assert.equal(activeButExpiredGrant.rows[0]?.deadline_due, true);

    // The already-rendered vote now reaches the API's unexpired-grant predicate and must fail closed.
    await expiredDelegatedVoteCard.getByRole("button", { name: "Approve", exact: true }).click();
    await page.waitForURL((url) =>
      url.pathname === "/dashboard/approvals" &&
      url.searchParams.get("error") === "forbidden",
    { timeout: 60_000, waitUntil: "domcontentloaded" });
    await page.getByText("Your organization role cannot perform that approval action.", { exact: true })
      .waitFor({ state: "visible", timeout: 30_000 });
    const grantAfterDeniedVote = await pool.query(
      "SELECT status, expires_at <= clock_timestamp() AS deadline_due FROM public.approval_delegation " +
      "WHERE id = $1 AND organization_id = $2",
      [expiryDelegation.id, organizationId],
    );
    assert.equal(grantAfterDeniedVote.rows[0]?.status, "active",
      name + " a denied expired-delegate vote must not trigger the lazy grant-status transition");
    assert.equal(grantAfterDeniedVote.rows[0]?.deadline_due, true);
    const deniedExpiredVoteRequest = await readRequest(pool, expiredVoteFixture);
    assert.equal(deniedExpiredVoteRequest.status, "pending",
      name + " an expired delegated vote must not transition the pending request");
    assert.equal((await readDecisions(pool, expiredVoteSubmitted.id)).length, 0,
      name + " an expired delegated vote must not insert an approval decision");
    assert.equal(await readConfiguration(pool, expiredVoteFixture), true,
      name + " an expired delegated vote must not apply the proposed disable");
    const deniedExpiredVoteAudit = await pool.query(
      "SELECT id FROM public.audit_event WHERE organization_id = $1 " +
      "AND resource_type = 'approval_request' AND resource_id = $2 " +
      "AND action = 'approval.vote_recorded' AND actor_id = $3",
      [organizationId, expiredVoteSubmitted.id, delegateId],
    );
    assert.equal(deniedExpiredVoteAudit.rowCount, 0,
      name + " an expired delegated-vote attempt must not emit a vote-recorded audit event");
    const snapshotAfterExpiredVoteDenial = await pool.query(
      "SELECT approver_subject, source, delegator_subject, delegation_id " +
      "FROM public.approval_request_approver WHERE approval_request_id = $1 ORDER BY approver_subject",
      [expiredVoteSubmitted.id],
    );
    assert.deepStrictEqual(snapshotAfterExpiredVoteDenial.rows, expiredVoteSnapshot,
      name + " grant expiry must not rewrite the request-time delegated voter snapshot");

    // The delegate's list view shows the elapsed deadline, but persistence/audit is lazy
    // and runs on grant mutations. Verify the display, then create a replacement grant
    // for the same subjects to invoke the existing expireRelated transaction path.
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load");
    const expiredIncomingDelegation = page.locator(".dashboard-approval-delegation-card")
      .filter({ has: page.getByText("Incoming delegation", { exact: true }) })
      .filter({ has: page.getByText("Expired", { exact: true }) });
    await expiredIncomingDelegation.waitFor({ state: "visible", timeout: 60_000 });
    await openAsForQA016(delegateEmail, ownerEmail);
    const replacementExpiryDelegation = await createDelegationForMember(page, pool);
    await assertDelegationAudit(pool, replacementExpiryDelegation.id, "approval.delegation.created", ownerId);
    const expiredDelegation = await waitForDelegatedGrant(pool, expiryDelegation.id, "expired");
    assert.ok(expiredDelegation.expired_at instanceof Date);
    const delegationExpiryAudit = await pool.query(
      "SELECT actor_type, actor_id, action FROM public.audit_event " +
      "WHERE organization_id = $1 AND resource_type = 'approval_delegation' " +
      "AND resource_id = $2 AND action = 'approval.delegation.expired' ORDER BY id",
      [organizationId, expiryDelegation.id],
    );
    assert.equal(delegationExpiryAudit.rowCount, 1,
      name + " lazy expiry must write exactly one delegation-expired audit event");
    assert.equal(delegationExpiryAudit.rows[0].actor_type, "service");
    assert.equal(delegationExpiryAudit.rows[0].actor_id, "approval-delegation-expiry");

    // The original request's two direct approvers can still complete its unchanged quorum.
    await openAsForQA016(ownerEmail, ownerEmail);
    let expiredVoteCard = approvalCard(page, expiredVoteFixture, "Pending");
    await expiredVoteCard.waitFor({ state: "visible", timeout: 60_000 });
    await expiredVoteCard.getByRole("button", { name: "Approve", exact: true }).click();
    await page.waitForURL((url) =>
      url.pathname === "/dashboard/approvals" &&
      url.searchParams.get("status") === "all" &&
      url.searchParams.get("notice") === "decision-recorded",
    { timeout: 60_000, waitUntil: "domcontentloaded" });
    assert.deepStrictEqual(await readDecisions(pool, expiredVoteSubmitted.id), [
      { actor_id: ownerId, decision: "approved" },
    ], name + " the grantor retains direct approval authority after grant expiry");
    assert.equal(await readConfiguration(pool, expiredVoteFixture), true,
      name + " one direct vote must leave the two-vote request pending");

    await openAsForQA016(ownerEmail, secondAdminEmail);
    expiredVoteCard = approvalCard(page, expiredVoteFixture, "Pending");
    await expiredVoteCard.waitFor({ state: "visible", timeout: 60_000 });
    await expiredVoteCard.getByRole("button", { name: "Approve", exact: true }).click();
    await page.waitForURL((url) =>
      url.pathname === "/dashboard/approvals" &&
      url.searchParams.get("status") === "all" &&
      url.searchParams.get("notice") === "decision-recorded",
    { timeout: 60_000, waitUntil: "domcontentloaded" });
    const expiredVoteApprovedCard = approvalCard(page, expiredVoteFixture, "Approved");
    await expiredVoteApprovedCard.waitFor({ state: "visible", timeout: 60_000 });
    await expiredVoteApprovedCard.getByText("2 of 2 required approvals", { exact: true })
      .waitFor({ state: "visible", timeout: 60_000 });
    const expiredVoteCompleted = await readRequest(pool, expiredVoteFixture);
    assert.equal(expiredVoteCompleted.status, "approved");
    assert.equal(expiredVoteCompleted.decided_by, secondAdminId);
    assert.deepStrictEqual(
      (await pool.query(
        "SELECT approver_subject, source, delegator_subject, delegation_id " +
        "FROM public.approval_request_approver WHERE approval_request_id = $1 ORDER BY approver_subject",
        [expiredVoteSubmitted.id],
      )).rows,
      expiredVoteSnapshot,
      name + " direct quorum completion must preserve the original delegated snapshot",
    );
    const expiredVoteDecisions = await readDecisions(pool, expiredVoteSubmitted.id);
    assert.equal(expiredVoteDecisions.length, 2);
    assert.deepStrictEqual(
      new Set(expiredVoteDecisions.map((row) => row.actor_id)),
      new Set([ownerId, secondAdminId]),
    );
    assert.equal(expiredVoteDecisions.some((row) => row.actor_id === delegateId), false);
    assert.equal(await readConfiguration(pool, expiredVoteFixture), false,
      name + " only the two direct votes may complete quorum and apply the proposed disable");

    await openAsForQA016(secondAdminEmail, ownerEmail);
    await saveQuorumPolicy(pool, page, 2);
    console.log(`${name}: expired delegation blocked its uncast vote; immutable snapshot retained and direct voters completed quorum`);

    console.log(`${name}: live delegation revocation blocked the uncast delegate vote; direct voters completed the unchanged quorum`);

    assert.deepEqual(pageErrors, [], name + " browser errors: " + pageErrors.join("; "));
    if (ignoredDiagnostics.length > 0) {
      console.log(name + ": ignored " + ignoredDiagnostics.length + " narrowly scoped Next.js development-server diagnostic(s)");
    }
    console.log(name + ": two-vote quorum, immutable request snapshot, policy update and delayed configuration application passed");
  } finally {
    await pool.end();
    await browser.close();
  }
}

const engineFailures = [];
for (const engine of engines) {
  configureEngineFixture();
  try {
    await runEngine(engine.name, engine.browserType);
  } catch (error) {
    engineFailures.push({ engine: engine.name, error });
    console.error(engine.name + " approval quorum lifecycle failed; continuing with remaining engines:", error);
  }
  try {
    await cleanupSharedFixtures();
  } catch (cleanupError) {
    engineFailures.push({ engine: engine.name + " fixture cleanup", error: cleanupError });
  }
}
if (engineFailures.length > 0) {
  throw new AggregateError(
    engineFailures.map((failure) => failure.error),
    "Cross-browser approval quorum and request-expiry smoke failed in: " + engineFailures.map((failure) => failure.engine).join(", "),
  );
}
console.log("Cross-browser approval quorum and request-expiry lifecycles passed in Chromium, Firefox and WebKit.");
