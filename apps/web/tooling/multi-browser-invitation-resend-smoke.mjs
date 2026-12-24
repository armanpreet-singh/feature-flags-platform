import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { realpath, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { Pool } from "pg";
import { verifyAccountEmail } from "./email-verification-fixture.mjs";

const expectedPlaywrightVersion = "1.65.2";
const baseUrl = new URL(process.env.MULTI_BROWSER_BASE_URL ?? "http://127.0.0.1:4317");
const databaseUrl = process.env.DATABASE_URL;

assert.equal(baseUrl.protocol, "http:", "Invitation resend smoke must use local HTTP");
assert.ok(["127.0.0.1", "localhost", "::1"].includes(baseUrl.hostname), "Browser origin must be loopback");
assert.equal(baseUrl.username, "");
assert.equal(baseUrl.password, "");
assert.equal(baseUrl.search, "");
assert.equal(baseUrl.hash, "");
assert.ok(databaseUrl, "DATABASE_URL must point at disposable CI PostgreSQL");
assert.equal(
  process.env.QA_023_DISPOSABLE_DATABASE_ACK,
  "true",
  "QA-023 requires an explicit acknowledgement that DATABASE_URL is disposable",
);
assert.equal(
  process.env.QA_024_DISPOSABLE_DATABASE_ACK,
  "true",
  "QA-024 requires an explicit acknowledgement that DATABASE_URL is disposable",
);
const databaseUrlObject = new URL(databaseUrl);
assert.ok(
  ["postgres:", "postgresql:"].includes(databaseUrlObject.protocol),
  "QA-023 DATABASE_URL must use PostgreSQL",
);
const databaseHost = databaseUrlObject.hostname.replaceAll("[", "").replaceAll("]", "");
assert.ok(
  ["127.0.0.1", "localhost", "::1"].includes(databaseHost),
  "QA-023 may only create and delete fixtures in loopback PostgreSQL",
);
assert.equal(
  process.env.ORGANIZATION_INVITATION_EMAIL_MODE,
  "stub",
  "Invitation resend browser tests must use the loopback-only stub sender",
);
assert.ok(process.env.BETTER_AUTH_SECRET, "BETTER_AUTH_SECRET is required for disposable account verification");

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

const suffix = randomUUID();
const ownerEmail = "qa-invitation-resend-owner-" + suffix + "@example.test";
const ownerName = "Cross-browser Invitation Owner";
const password = "Cross-Browser-" + suffix + "-Pw123!";
const organizationName = "Invitation Resend " + suffix.slice(0, 8);
const organizationSlug = "invitation-resend-" + suffix.slice(0, 12);
const pool = new Pool({ connectionString: databaseUrl, max: 2, connectionTimeoutMillis: 5_000 });
const invitationIds = [];
const cleanupErrors = [];
pool.on("error", (error) => {
  console.error("QA-023 PostgreSQL pool error:", error);
  cleanupErrors.push("PostgreSQL pool error");
});
const expiryFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

let ownerId = null;
let organizationId = null;
let ownerReady = false;

function knownWebKitDiagnostic(message) {
  const prefix = "/" + baseUrl.host + "/";
  const suffixText = " due to access control checks.";
  if (!message.startsWith(prefix) || !message.endsWith(suffixText)) return false;
  const resource = message.slice(prefix.length, -suffixText.length);
  return resource === "__nextjs_original-stack-frames" ||
    resource.startsWith("profile?_rsc=") ||
    resource.startsWith("organizations?_rsc=");
}

async function registerOwner(page) {
  await page.goto(new URL("/sign-up", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.locator('form.auth-form[data-hydrated="true"]').waitFor({ state: "visible", timeout: 15_000 });
  await page.locator('input[name="name"]').fill(ownerName);
  await page.locator('input[name="email"]').fill(ownerEmail);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('input[name="confirmPassword"]').fill(password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(
    (url) => url.pathname === "/sign-in" && url.searchParams.get("registered") === "1",
    { timeout: 60_000, waitUntil: "domcontentloaded" },
  );
  assert.match(await page.locator("body").innerText(), /If your registration was accepted/);

  const user = await pool.query(
    'SELECT "id" FROM auth."user" WHERE "email" = $1 LIMIT 1',
    [ownerEmail],
  );
  assert.equal(user.rowCount, 1, "Owner test account was not persisted");
  ownerId = user.rows[0].id;
  await verifyAccountEmail({
    baseUrl,
    email: ownerEmail,
    userId: ownerId,
    secret: process.env.BETTER_AUTH_SECRET,
  });
  ownerReady = true;
}

async function signInOwner(page, engineName, diagnostics) {
  await page.goto(new URL("/sign-in?callbackURL=%2Fprofile", baseUrl).toString(), {
    waitUntil: "domcontentloaded",
  });
  await page.locator('form.auth-form[data-hydrated="true"]').waitFor({ state: "visible", timeout: 15_000 });
  await page.locator('input[name="email"]').fill(ownerEmail);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('form button[type="submit"]').click();

  const reachedProfile = await page.waitForFunction(
    (email) => window.location.pathname === "/profile" &&
      (document.body?.textContent ?? "").includes(email),
    ownerEmail,
    { timeout: 45_000 },
  ).then(() => true).catch(() => false);

  if (!reachedProfile) {
    await page.goto(new URL("/profile", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  }
  const currentUrl = new URL(page.url());
  const profileText = await page.locator("body").innerText();
  assert.equal(
    currentUrl.pathname,
    "/profile",
    engineName + " sign-in did not establish a server-validated profile session: " + profileText.slice(0, 500),
  );
  assert.ok(profileText.includes(ownerEmail), engineName + " profile did not show the owner account");
  assert.deepEqual(diagnostics.pageErrors, [], engineName + " browser errors: " + diagnostics.pageErrors.join("; "));
}

async function ensureOrganization(page) {
  if (organizationId) return;
  await page.goto(new URL("/organizations", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  const form = page.locator(".organization-create form");
  await form.waitFor({ state: "visible", timeout: 60_000 });
  await form.locator('input[autocomplete="organization"]').fill(organizationName);
  await form.locator('input[autocomplete="off"]').fill(organizationSlug);
  await form.locator('button[type="submit"]').click();
  await page.getByRole("status").filter({
    hasText: "Organization created. You are its owner.",
  }).waitFor({ state: "visible", timeout: 60_000 });

  organizationId = await page.evaluate(async (expectedName) => {
    const response = await fetch("/api/organizations", { credentials: "include" });
    if (!response.ok) return null;
    const organizations = await response.json();
    return organizations.find((item) => item.name === expectedName)?.id ?? null;
  }, organizationName);
  assert.equal(typeof organizationId, "string", "Owner-created organization was not returned by the server");
}

async function activateOrganization(page) {
  await page.goto(new URL("/organizations", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  const card = page.locator(".organization-card").filter({
    has: page.getByRole("heading", { name: organizationName, exact: true }),
  });
  await card.waitFor({ state: "visible", timeout: 60_000 });
  const active = card.locator(".organization-active");
  if (!(await active.isVisible().catch(() => false))) {
    await card.locator(".organization-switch").click();
  }
  await active.waitFor({ state: "visible", timeout: 60_000 });
  // setActive triggers router.refresh(); settle the RSC navigation before the resend journey navigates again.
  await page.waitForLoadState("networkidle");
}

async function seedInvitation(email, expired) {
  const invitationId = randomUUID();
  invitationIds.push(invitationId);
  const expiresAt = new Date(Date.now() + (expired ? -60_000 : 7 * 24 * 60 * 60 * 1_000));
  const sql = 'INSERT INTO auth.invitation ' +
    '("id", "email", "inviterId", "organizationId", "role", "status", "createdAt", "expiresAt") ' +
    'VALUES ($1, $2, $3, $4, $5, $6, NOW(), $7) RETURNING "expiresAt"';
  const result = await pool.query(sql, [
    invitationId, email, ownerId, organizationId, "member", "pending", expiresAt,
  ]);
  assert.equal(result.rowCount, 1, "The disposable pending invitation was not created");
  return { id: invitationId, email, expiresAt: result.rows[0].expiresAt };
}

function invitationCard(page, email) {
  return page.locator(".organization-card").filter({
    has: page.getByRole("heading", { name: email, exact: true }),
  });
}

async function verifyResendJourney(page, engineName) {
  const activeEmail = "qa-invitation-resend-" + engineName.toLowerCase() + "-" + suffix + "@example.test";
  const expiredEmail = "qa-invitation-expired-" + engineName.toLowerCase() + "-" + suffix + "@example.test";
  const activeInvitation = await seedInvitation(activeEmail, false);
  const expiredInvitation = await seedInvitation(expiredEmail, true);

  await page.goto(new URL("/organizations", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  const activeCard = invitationCard(page, activeEmail);
  await activeCard.waitFor({ state: "visible", timeout: 60_000 });
  const resendButton = activeCard.getByRole("button", {
    name: "Resend invitation for " + activeEmail,
    exact: true,
  });
  await resendButton.waitFor({ state: "visible", timeout: 30_000 });

  const expiredCard = invitationCard(page, expiredEmail);
  await expiredCard.waitFor({ state: "visible", timeout: 30_000 });
  await expiredCard.getByText("Expired", { exact: true }).waitFor({ state: "visible" });
  assert.equal(
    await expiredCard.getByRole("button", {
      name: "Resend invitation for " + expiredEmail,
      exact: true,
    }).count(),
    0,
    engineName + " exposed a resend action for an expired invitation",
  );
  assert.match(
    await expiredCard.innerText(),
    /Expired invitations cannot be resent/,
    engineName + " did not explain why the expired invitation cannot be resent",
  );

  const resendUrl = new URL("/api/organizations/invitations/resend", baseUrl).toString();
  const fetchProbeName = "__qa023InvitationResendProbe";
  const expiredApiResponse = await page.evaluate(async ({ endpoint, invitationId }) => {
    const response = await fetch(endpoint, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ invitationId }),
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  }, { endpoint: resendUrl, invitationId: expiredInvitation.id });
  assert.ok(
    expiredApiResponse.status >= 400,
    engineName + " resend API accepted an expired invitation ID",
  );

  try {
    // Hold only the resend fetch in-page so the test can issue both click
    // events in one task before allowing the real loopback API request through.
    // This avoids Playwright Route lifecycle races while preserving the real
    // HTTP handler, database writes and response assertions below.
    await page.evaluate(({ endpoint, probeName }) => {
      const originalFetch = window.fetch.bind(window);
      let releaseGate;
      let resolveCompletion;
      const gate = new Promise((resolve) => { releaseGate = resolve; });
      const completion = new Promise((resolve) => { resolveCompletion = resolve; });
      const probe = {
        calls: [],
        completion,
        release: () => releaseGate(),
        restore: () => {
          window.fetch = originalFetch;
          delete window[probeName];
        },
      };
      window[probeName] = probe;
      window.fetch = (input, init) => {
        const rawUrl = input instanceof Request ? input.url : String(input);
        const url = new URL(rawUrl, window.location.href).toString();
        if (url !== endpoint) return originalFetch(input, init);
        const request = input instanceof Request ? input : null;
        probe.calls.push({
          url,
          method: String(init?.method ?? request?.method ?? "GET").toUpperCase(),
          body: typeof init?.body === "string" ? init.body : null,
        });
        return gate.then(async () => {
          try {
            const response = await originalFetch(input, init);
            const body = await response.clone().json().catch(() => null);
            resolveCompletion({ status: response.status, body });
            return response;
          } catch (error) {
            resolveCompletion({
              status: null,
              body: null,
              error: error instanceof Error ? error.message : String(error),
            });
            throw error;
          }
        });
      };
    }, { endpoint: resendUrl, probeName: fetchProbeName });
    // Dispatch two events synchronously before React can commit the disabled
    // state. The shared mutation ref must reject the second handler invocation.
    const dispatched = await page.evaluate(({ email, probeName }) => {
      const button = [...document.querySelectorAll("button[aria-label]")]
        .find((candidate) => candidate.getAttribute("aria-label") === "Resend invitation for " + email);
      if (!(button instanceof HTMLButtonElement)) {
        throw new Error("Resend button disappeared before the duplicate-click test");
      }
      const dispatchClick = () => button.dispatchEvent(new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        view: window,
      }));
      dispatchClick();
      dispatchClick();
      return window[probeName].calls.slice();
    }, { email: activeEmail, probeName: fetchProbeName });

    assert.equal(
      dispatched.length,
      1,
      engineName + " issued more than one resend fetch for two synchronous click events",
    );
    const request = dispatched[0];
    assert.equal(request.method, "POST");
    assert.deepEqual(
      JSON.parse(request.body),
      { invitationId: activeInvitation.id },
      engineName + " resend request must contain only the invitation identifier",
    );

    // React must render the pending state only after the two same-task events
    // have already exercised the synchronous mutation guard.
    await page.waitForFunction(
      (email) => [...document.querySelectorAll("button[aria-label]")]
        .some((button) =>
          button.getAttribute("aria-label") === "Resend invitation for " + email &&
          button instanceof HTMLButtonElement &&
          button.disabled,
        ),
      activeEmail,
      { timeout: 5_000 },
    );
    assert.equal(await resendButton.isDisabled(), true);
    // A further click after the UI has disabled the control must also be inert.
    await resendButton.dispatchEvent("click");
    const pendingFetchCount = await page.evaluate(
      (probeName) => window[probeName].calls.length,
      fetchProbeName,
    );
    assert.equal(
      pendingFetchCount,
      1,
      engineName + " issued another resend fetch after the UI disabled the control",
    );

    await page.evaluate(
      (probeName) => window[probeName].release(),
      fetchProbeName,
    );
    let completionTimer;
    const completedRequest = await Promise.race([
      page.evaluate(
        async (probeName) => await window[probeName].completion,
        fetchProbeName,
      ),
      new Promise((_, reject) => {
        completionTimer = setTimeout(
          () => reject(new Error(engineName + " resend fetch did not settle within 15 seconds")),
          15_000,
        );
      }),
    ]).finally(() => clearTimeout(completionTimer));
    assert.equal(
      completedRequest.error,
      undefined,
      engineName + " resend fetch rejected: " + (completedRequest.error ?? ""),
    );
    assert.equal(completedRequest.status, 200, engineName + " resend route failed");
    assert.ok(
      completedRequest.body && typeof completedRequest.body === "object",
      engineName + " resend route returned a non-JSON response",
    );
    const payload = completedRequest.body;
    assert.equal(payload.resent, true, engineName + " did not confirm a new stub delivery");
    assert.equal(typeof payload.expiresAt, "string", engineName + " omitted the persisted invitation expiry");

    await page.getByRole("status").filter({
      hasText: "A new invitation email was sent.",
    }).waitFor({ state: "visible", timeout: 30_000 });

    const persisted = await pool.query(
      'SELECT "status", "expiresAt" FROM auth.invitation WHERE "id" = $1',
      [activeInvitation.id],
    );
    assert.equal(persisted.rowCount, 1);
    assert.equal(persisted.rows[0].status, "pending", engineName + " resend changed invitation lifecycle status");
    assert.ok(
      persisted.rows[0].expiresAt.getTime() > new Date(activeInvitation.expiresAt).getTime(),
      engineName + " resend did not persist its extended expiry",
    );
    assert.equal(
      new Date(payload.expiresAt).getTime(),
      persisted.rows[0].expiresAt.getTime(),
      engineName + " returned an expiry that differs from PostgreSQL",
    );

    await page.evaluate(
      (probeName) => window[probeName].restore(),
      fetchProbeName,
    );
    await page.reload({ waitUntil: "domcontentloaded" });
    const refreshedCard = invitationCard(page, activeEmail);
    await refreshedCard.waitFor({ state: "visible", timeout: 30_000 });
    const expiryText = await refreshedCard.locator(".organization-card-copy p")
      .filter({ hasText: "Expires:" })
      .innerText();
    assert.ok(
      expiryText.includes(expiryFormatter.format(persisted.rows[0].expiresAt)),
      engineName + " did not render the persisted expiry after a full refresh",
    );
    assert.equal(
      await refreshedCard.getByRole("button", {
        name: "Resend invitation for " + activeEmail,
        exact: true,
      }).isDisabled(),
      false,
      engineName + " left the resend control disabled after the request completed",
    );
  } finally {
    await page.evaluate((probeName) => {
      const probe = window[probeName];
      if (!probe) return;
      probe.release();
      probe.restore();
    }, fetchProbeName).catch(() => {});
  }
}



async function keepInvitation(page, email) {
  const card = invitationCard(page, email);
  await card.waitFor({ state: "visible", timeout: 30_000 });
  const cancelButton = card.getByRole("button", {
    name: "Cancel invitation for " + email,
    exact: true,
  });
  await cancelButton.waitFor({ state: "visible", timeout: 30_000 });

  await cancelButton.click();
  const keepButton = card.getByRole("button", { name: "Keep invitation", exact: true });
  const confirmButton = card.getByRole("button", { name: "Confirm cancellation", exact: true });
  await keepButton.waitFor({ state: "visible", timeout: 10_000 });
  await confirmButton.waitFor({ state: "visible", timeout: 10_000 });
  await keepButton.click();
  await confirmButton.waitFor({ state: "hidden", timeout: 10_000 });
  await cancelButton.waitFor({ state: "visible", timeout: 10_000 });
}

async function getInvitationStatus(invitationId) {
  return pool.query(
    'SELECT "status" FROM auth.invitation WHERE "id" = $1',
    [invitationId],
  );
}

async function verifyInvitationPending(fixture, engineName) {
  const result = await getInvitationStatus(fixture.id);
  assert.equal(result.rowCount, 1, engineName + " deleted the invitation after Keep invitation was selected");
  assert.equal(
    result.rows[0].status,
    "pending",
    engineName + " changed invitation state when Keep invitation was selected",
  );
}

async function performCancellation(page, email) {
  const card = invitationCard(page, email);
  await card.getByRole("button", {
    name: "Cancel invitation for " + email,
    exact: true,
  }).click();
  const confirmButton = card.getByRole("button", {
    name: "Confirm cancellation",
    exact: true,
  });
  await confirmButton.waitFor({ state: "visible", timeout: 10_000 });
  await confirmButton.click();
  await page.getByRole("status").filter({ hasText: "Invitation canceled." })
    .waitFor({ state: "visible", timeout: 30_000 });
  await card.waitFor({ state: "detached", timeout: 30_000 });
}

async function verifyDatabaseState(cancelFixture, keepFixture, engineName) {
  const [canceled, kept] = await Promise.all([
    getInvitationStatus(cancelFixture.id),
    getInvitationStatus(keepFixture.id),
  ]);
  assert.equal(canceled.rowCount, 1, engineName + " deleted rather than canceled the invitation");
  assert.equal(
    canceled.rows[0].status,
    "canceled",
    engineName + " did not persist canceled invitation state",
  );
  assert.equal(kept.rowCount, 1);
  assert.equal(
    kept.rows[0].status,
    "pending",
    engineName + " changed the unrelated pending invitation",
  );
}

async function verifyCancellationRefresh(page, cancelEmail, keepEmail, engineName) {
  await page.reload({ waitUntil: "domcontentloaded" });
  const keptCard = invitationCard(page, keepEmail);
  await keptCard.waitFor({ state: "visible", timeout: 30_000 });
  assert.equal(
    await invitationCard(page, cancelEmail).count(),
    0,
    engineName + " rendered a canceled invitation again after a full refresh",
  );
  assert.equal(
    await keptCard.getByRole("button", {
      name: "Cancel invitation for " + keepEmail,
      exact: true,
    }).count(),
    1,
    engineName + " did not preserve the unrelated pending invitation action",
  );
}

async function verifyCancellationJourney(page, engineName) {
  const cancelEmail =
    "qa-invitation-cancel-" + engineName.toLowerCase() + "-" + suffix + "@example.test";
  const keepEmail =
    "qa-invitation-keep-" + engineName.toLowerCase() + "-" + suffix + "@example.test";
  const cancelFixture = await seedInvitation(cancelEmail, false);
  const keepFixture = await seedInvitation(keepEmail, false);

  await page.goto(new URL("/organizations", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");

  await keepInvitation(page, cancelEmail);
  const keptAfterDismissalCard = invitationCard(page, cancelEmail);
  await keptAfterDismissalCard.waitFor({ state: "visible", timeout: 10_000 });
  assert.equal(
    await page.getByRole("status").filter({ hasText: "Invitation canceled." }).isVisible(),
    false,
    engineName + " showed cancellation success after Keep invitation was selected",
  );
  await verifyInvitationPending(cancelFixture, engineName);

  await performCancellation(page, cancelEmail);
  await invitationCard(page, keepEmail).waitFor({ state: "visible", timeout: 10_000 });
  await verifyDatabaseState(cancelFixture, keepFixture, engineName);
  await verifyCancellationRefresh(page, cancelEmail, keepEmail, engineName);
}

async function runEngine(engineName, browserType) {
  const browser = await browserType.launch({ headless: true });
  const pageErrors = [];
  const requestFailures = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.on("pageerror", (error) => {
      if (!(engineName === "WebKit" && knownWebKitDiagnostic(error.message))) {
        pageErrors.push(error.message);
      }
    });
    page.on("requestfailed", (request) => {
      const requestUrl = new URL(request.url());
      if (
        requestUrl.origin === baseUrl.origin &&
        (requestUrl.pathname.startsWith("/api/auth/") ||
          requestUrl.pathname.startsWith("/api/organizations/"))
      ) {
        requestFailures.push(
          request.method() + " " + requestUrl.pathname + ": " +
            (request.failure()?.errorText ?? "unknown failure"),
        );
      }
    });

    if (!ownerReady) await registerOwner(page);
    await signInOwner(page, engineName, { pageErrors, requestFailures });
    await ensureOrganization(page);
    await activateOrganization(page);
    await verifyResendJourney(page, engineName);
    await verifyCancellationJourney(page, engineName);

    assert.deepEqual(pageErrors, [], engineName + " uncaught browser errors: " + pageErrors.join("; "));
    assert.deepEqual(requestFailures, [], engineName + " failed browser requests: " + requestFailures.join("; "));
    console.log(engineName + ": invitation resend and cancellation UI, duplicate-request suppression, persistence and expired-invitation denial passed");
    await context.close();
  } finally {
    await browser.close();
  }
}

async function cleanupQuery(description, sql, values) {
  try {
    await pool.query(sql, values);
  } catch (error) {
    console.error("QA-023 cleanup failed (" + description + "):", error);
    cleanupErrors.push(description);
  }
}

async function cleanupFixtures() {
  // Resolve IDs from unique fixture values too, so a failure halfway through
  // signup or organization provisioning does not leave disposable rows behind.
  if (!ownerId) {
    try {
      const owner = await pool.query(
        'SELECT "id" FROM auth."user" WHERE "email" = $1 LIMIT 1',
        [ownerEmail],
      );
      ownerId = owner.rows[0]?.id ?? null;
    } catch (error) {
      console.error("QA-023 cleanup failed (resolve owner account):", error);
      cleanupErrors.push("resolve owner account");
    }
  }
  if (!organizationId) {
    try {
      const organization = await pool.query(
        'SELECT "id" FROM auth.organization WHERE "slug" = $1 LIMIT 1',
        [organizationSlug],
      );
      organizationId = organization.rows[0]?.id ?? null;
    } catch (error) {
      console.error("QA-023 cleanup failed (resolve organization):", error);
      cleanupErrors.push("resolve organization");
    }
  }
  if (organizationId) {
    await cleanupQuery(
      "invitations",
      'DELETE FROM auth.invitation WHERE "organizationId" = $1',
      [organizationId],
    );
    await cleanupQuery(
      "organization memberships",
      'DELETE FROM auth.member WHERE "organizationId" = $1',
      [organizationId],
    );
    await cleanupQuery(
      "organization",
      'DELETE FROM auth.organization WHERE "id" = $1',
      [organizationId],
    );
  }
  if (!organizationId && invitationIds.length > 0) {
    await cleanupQuery(
      "orphaned fixture invitations",
      'DELETE FROM auth.invitation WHERE "id" = ANY($1::text[])',
      [invitationIds],
    );
  }
  if (ownerId) {
    await cleanupQuery(
      "owner sessions",
      'DELETE FROM auth.session WHERE "userId" = $1',
      [ownerId],
    );
    await cleanupQuery(
      "owner accounts",
      'DELETE FROM auth.account WHERE "userId" = $1',
      [ownerId],
    );
    await cleanupQuery(
      "owner account",
      'DELETE FROM auth."user" WHERE "id" = $1',
      [ownerId],
    );
  }
}

const engineErrors = [];
for (const engine of engines) {
  try {
    await runEngine(engine.name, engine.browserType);
  } catch (error) {
    engineErrors.push(
      engine.name + ": " + (error instanceof Error ? error.stack ?? error.message : String(error)),
    );
  }
}
let primaryError = engineErrors.length > 0
  ? new Error("QA-023 browser engine failures:\n" + engineErrors.join("\n"))
  : null;

try {
  await cleanupFixtures();
} catch (error) {
  if (primaryError) {
    console.error("QA-023 cleanup failed while preserving the original test failure:", error);
  } else {
    primaryError = error;
  }
}

try {
  await pool.end();
} catch (error) {
  if (!primaryError) {
    primaryError = error;
  } else {
    console.error("QA-023 pool.end failed while preserving the primary failure:", error);
  }
}
if (cleanupErrors.length > 0 && !primaryError) {
  primaryError = new Error("QA-023 cleanup did not complete: " + cleanupErrors.join(", "));
}
if (primaryError) throw primaryError;

console.log("Cross-browser organization invitation resend and cancellation smoke passed in Chromium, Firefox and WebKit.");
