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

assert.equal(baseUrl.protocol, "http:", "Project/flag lifecycle smoke must use local HTTP");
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

const password = "Cross-Browser-Project-Flag-E2E-Password-123";
const suffix = randomUUID();
const ownerEmail = "qa-project-flag-owner-" + suffix + "@example.test";
const organizationName = "Project Flag Lifecycle " + suffix.slice(0, 8);
const organizationSlug = "project-flag-lifecycle-" + suffix.slice(0, 12);

let ownerId = null;
let organizationId = null;
let ownerRegistered = false;
const cleanupErrors = [];

function knownWebKitDiagnostic(message) {
  const prefix = "/" + baseUrl.host + "/";
  const suffixText = " due to access control checks.";
  if (!message.startsWith(prefix) || !message.endsWith(suffixText)) return false;
  const resource = message.slice(prefix.length, -suffixText.length);
  return resource === "__nextjs_original-stack-frames" ||
    resource.startsWith("profile?_rsc=") ||
    resource.startsWith("organizations?_rsc=") ||
    resource.startsWith("dashboard?_rsc=") ||
    resource.startsWith("dashboard?projectId=");
}

async function register(page) {
  await page.goto(new URL("/sign-up", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.locator('input[name="confirmPassword"]').waitFor({ state: "visible" });
  await page.locator('input[name="name"]').fill("Cross-browser Project Flag Owner");
  await page.locator('input[name="email"]').fill(ownerEmail);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('input[name="confirmPassword"]').fill(password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(
    (url) => url.pathname === "/sign-in" && url.searchParams.get("registered") === "1",
    { timeout: 60_000, waitUntil: "domcontentloaded" },
  );
  assert.match((await page.locator("body").textContent()) ?? "", /If your registration was accepted/);
}

async function signIn(page, name, diagnostics) {
  await page.goto(new URL("/sign-in?callbackURL=%2Fprofile", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  // WebKit can report network idle just before the client submit handler is ready.
  await page.waitForTimeout(500);
  await page.locator('input[name="email"]').waitFor({ state: "visible" });
  await page.locator('input[name="email"]').fill(ownerEmail);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('form button[type="submit"]').click();
  try {
    await page.waitForURL((url) => url.pathname === "/profile", { timeout: 60_000, waitUntil: "domcontentloaded" });
  } catch (error) {
    const body = await page.locator("body").innerText().catch(() => "");
    console.error(
      name + " sign-in diagnostics: " + JSON.stringify({
        url: page.url(),
        body: body.slice(0, 1_500),
        pageErrors: diagnostics.pageErrors,
        requestFailures: diagnostics.requestFailures,
        authResponses: diagnostics.authResponses,
      }),
    );
    throw error;
  }
  await page.waitForFunction((address) => (document.body?.textContent ?? "").includes(address), ownerEmail, { timeout: 60_000 });
}

async function ensureOwner(pool, page) {
  if (ownerRegistered) return;
  await register(page);
  const owner = await pool.query('SELECT "id" FROM auth."user" WHERE "email" = $1 LIMIT 1', [ownerEmail]);
  assert.equal(owner.rowCount, 1, "Owner test account was not persisted");
  ownerId = owner.rows[0].id;
  await verifyAccountEmail({
    baseUrl, email: ownerEmail, userId: ownerId,
    secret: process.env.BETTER_AUTH_SECRET,
  });
  ownerRegistered = true;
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
}

async function activateOrganization(page) {
  await page.goto(new URL("/organizations", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  const organizationCard = page.locator(".organization-card").filter({
    has: page.getByRole("heading", { name: organizationName, exact: true }),
  });
  await organizationCard.waitFor({ state: "visible", timeout: 60_000 });
  const activeBadge = organizationCard.locator(".organization-active");
  if (!(await activeBadge.isVisible().catch(() => false))) {
    const switchButton = organizationCard.locator(".organization-switch");
    await switchButton.waitFor({ state: "visible", timeout: 60_000 });
    await switchButton.click();
  }
  await activeBadge.waitFor({ state: "visible", timeout: 60_000 });
  // Let the organization page's RSC work finish before the dashboard navigation.
  await page.waitForLoadState("networkidle");
}

async function runEngine(name, browserType) {
  const browser = await browserType.launch({ headless: true });
  const pool = new Pool({ connectionString: databaseUrl, max: 2, connectionTimeoutMillis: 5_000 });
  const pageErrors = [];
  const requestFailures = [];
  const authResponses = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.on("pageerror", (error) => {
      if (!(name === "WebKit" && knownWebKitDiagnostic(error.message))) {
        pageErrors.push(error.message);
      }
    });
    page.on("requestfailed", (request) => {
      if (request.url().includes("/api/auth/")) {
        requestFailures.push(
          request.method() + " " + request.url() + ": " + (request.failure()?.errorText ?? "unknown failure"),
        );
      }
    });
    page.on("response", (response) => {
      if (response.url().includes("/api/auth/")) {
        authResponses.push(response.status() + " " + response.url());
      }
    });

    await ensureOwner(pool, page);
    await signIn(page, name, { pageErrors, requestFailures, authResponses });
    await ensureOrganization(pool, page);
    await activateOrganization(page);

    const projectName = "Browser Managed " + name + " " + randomUUID().slice(0, 8);
    const projectSlug = "browser-managed-" + name.toLowerCase() + "-" + randomUUID().slice(0, 8);
    const flagKey = "browser-managed-" + name.toLowerCase() + "-" + randomUUID().slice(0, 8);
    const initialFlagName = "Browser-managed flag";
    const updatedFlagName = "Browser-managed flag updated";
    const initialDescription = "Created through the authenticated dashboard browser flow.";
    const updatedDescription = "Updated through the authenticated dashboard browser flow.";

    await page.goto(new URL("/dashboard", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle");
    const projectForm = page.locator(".dashboard-layout aside .dashboard-create form");
    await projectForm.waitFor({ state: "visible", timeout: 60_000 });
    await projectForm.locator('input[name="name"]').fill(projectName);
    await projectForm.locator('input[name="slug"]').fill(projectSlug);
    await projectForm.locator('button[type="submit"]').click();
    const projectLink = projectForm.locator('[role="status"] a');
    await projectLink.waitFor({ state: "visible", timeout: 60_000 });
    const projectHref = await projectLink.getAttribute("href");
    assert.equal(typeof projectHref, "string", name + " project creation did not return a dashboard link");
    const projectId = new URL(projectHref, baseUrl).searchParams.get("projectId");
    assert.equal(typeof projectId, "string", name + " created project ID was missing from its dashboard link");

    const createdProject = await pool.query(
      "SELECT id, name, slug, archived_at FROM public.project WHERE id = $1 AND organization_id = $2",
      [projectId, organizationId],
    );
    assert.equal(createdProject.rowCount, 1, name + " project created through the UI must persist for the active organization");
    assert.equal(createdProject.rows[0].name, projectName);
    assert.equal(createdProject.rows[0].slug, projectSlug);
    assert.equal(createdProject.rows[0].archived_at, null, name + " newly created project must be active");

    await page.goto(new URL(projectHref, baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle");
    const flagCreateSection = page.locator('section[aria-labelledby="flag-create-title"]');
    const createFlagForm = flagCreateSection.locator("form");
    await createFlagForm.waitFor({ state: "visible", timeout: 60_000 });
    await createFlagForm.locator('input[name="key"]').fill(flagKey);
    await createFlagForm.locator('input[name="name"]').fill(initialFlagName);
    await createFlagForm.locator('textarea[name="description"]').fill(initialDescription);
    await createFlagForm.locator('button[type="submit"]').click();
    await flagCreateSection.locator('[role="status"]').filter({ hasText: "Feature flag created." }).waitFor({ state: "visible", timeout: 60_000 });

    const createdFlag = await pool.query(
      "SELECT id, key, name, description, archived_at FROM public.feature_flag WHERE project_id = $1 AND key = $2",
      [projectId, flagKey],
    );
    assert.equal(createdFlag.rowCount, 1, name + " browser-created flag must be persisted exactly once");
    const flagId = createdFlag.rows[0].id;
    assert.equal(createdFlag.rows[0].name, initialFlagName);
    assert.equal(createdFlag.rows[0].description, initialDescription);
    assert.equal(createdFlag.rows[0].archived_at, null);

    const editDetails = page.locator(".dashboard-flag-edit");
    await editDetails.locator("summary").click();
    await editDetails.locator('form input[name="name"]').fill(updatedFlagName);
    await editDetails.locator('form textarea[name="description"]').fill(updatedDescription);
    await editDetails.locator('form button[type="submit"]').click();
    // The success status lives inside a collapsed <details> element; observe
    // its rendered text rather than requiring the collapsed node to be visible.
    await page.waitForFunction(
      () => document.querySelector(".dashboard-flag-edit [role=status]")?.textContent?.includes("Feature flag details updated.") === true,
      null,
      { timeout: 60_000 },
    );

    const updatedFlag = await pool.query(
      "SELECT name, description, archived_at FROM public.feature_flag WHERE id = $1 AND project_id = $2",
      [flagId, projectId],
    );
    assert.equal(updatedFlag.rowCount, 1, name + " updated flag must remain persisted");
    assert.equal(updatedFlag.rows[0].name, updatedFlagName);
    assert.equal(updatedFlag.rows[0].description, updatedDescription);
    assert.equal(updatedFlag.rows[0].archived_at, null, name + " metadata update must not archive the flag");

    const archiveForm = page.locator(".dashboard-archive-form");
    await archiveForm.locator("button.dashboard-danger-submit").click();
    const archiveConfirmation = page.locator(".dashboard-archive-confirmation");
    await archiveConfirmation.locator('button[type="submit"]').waitFor({ state: "visible", timeout: 30_000 });
    assert.equal(
      (await archiveConfirmation.locator("p").textContent() ?? "").includes(flagKey),
      true,
      name + " archive confirmation must identify the flag key",
    );
    await archiveConfirmation.locator('button[type="submit"]').click();
    await page.waitForURL(
      (url) => url.searchParams.get("notice") === "flag-archived",
      { timeout: 60_000, waitUntil: "domcontentloaded" },
    );
    await page.locator(".dashboard-flag-card").waitFor({ state: "detached", timeout: 30_000 });

    const archivedFlag = await pool.query(
      "SELECT id, key, name, description, archived_at FROM public.feature_flag WHERE id = $1 AND project_id = $2",
      [flagId, projectId],
    );
    assert.equal(archivedFlag.rowCount, 1, name + " archive must retain the feature-flag row");
    assert.equal(archivedFlag.rows[0].key, flagKey);
    assert.equal(archivedFlag.rows[0].archived_at instanceof Date, true, name + " archive must persist a timestamp");

    await createFlagForm.locator('input[name="key"]').fill(flagKey);
    await createFlagForm.locator('input[name="name"]').fill("Attempted key reuse");
    await createFlagForm.locator('button[type="submit"]').click();
    await flagCreateSection.locator('[role="alert"]').filter({
      hasText: "A feature flag with this key already exists in the project.",
    }).waitFor({ state: "visible", timeout: 60_000 });
    const retainedFlagCount = await pool.query(
      "SELECT COUNT(*)::int AS count FROM public.feature_flag WHERE project_id = $1 AND key = $2",
      [projectId, flagKey],
    );
    assert.equal(retainedFlagCount.rows[0].count, 1, name + " archived-key reuse must not create a second flag");

    assert.deepEqual(pageErrors, [], name + " browser errors: " + pageErrors.join("; "));
    console.log(name + ": project creation, flag create/edit/archive and archived-key reservation passed");
  } finally {
    await pool.end();
    await browser.close();
  }
}

async function cleanupQuery(pool, description, sql, values) {
  try {
    await pool.query(sql, values);
  } catch (error) {
    console.error("QA-009 cleanup failed (" + description + "):", error);
    cleanupErrors.push(description);
  }
}

async function cleanupSharedFixtures() {
  const pool = new Pool({ connectionString: databaseUrl, max: 1, connectionTimeoutMillis: 5_000 });
  let cleanupOwnerId = ownerId;
  let cleanupOrganizationId = organizationId;
  try {
    if (!cleanupOwnerId) {
      const owner = await pool.query('SELECT "id" FROM auth."user" WHERE "email" = $1 LIMIT 1', [ownerEmail]);
      cleanupOwnerId = owner.rows[0]?.id ?? null;
    }
    if (!cleanupOrganizationId) {
      const organization = await pool.query('SELECT "id" FROM auth.organization WHERE "slug" = $1 LIMIT 1', [organizationSlug]);
      cleanupOrganizationId = organization.rows[0]?.id ?? null;
    }
    if (cleanupOrganizationId) {
      await cleanupQuery(pool, "audit events", "DELETE FROM public.audit_event WHERE organization_id = $1", [cleanupOrganizationId]);
      await cleanupQuery(
        pool,
        "environment configs",
        "DELETE FROM public.flag_environment_config WHERE project_id IN (SELECT id FROM public.project WHERE organization_id = $1)",
        [cleanupOrganizationId],
      );
      await cleanupQuery(
        pool,
        "feature flags",
        "DELETE FROM public.feature_flag WHERE project_id IN (SELECT id FROM public.project WHERE organization_id = $1)",
        [cleanupOrganizationId],
      );
      await cleanupQuery(
        pool,
        "environments",
        "DELETE FROM public.environment WHERE project_id IN (SELECT id FROM public.project WHERE organization_id = $1)",
        [cleanupOrganizationId],
      );
      await cleanupQuery(pool, "projects", "DELETE FROM public.project WHERE organization_id = $1", [cleanupOrganizationId]);
      await cleanupQuery(pool, "organization memberships", 'DELETE FROM auth.member WHERE "organizationId" = $1', [cleanupOrganizationId]);
      await cleanupQuery(pool, "organization", 'DELETE FROM auth.organization WHERE "id" = $1', [cleanupOrganizationId]);
    }
    if (cleanupOwnerId) {
      await cleanupQuery(pool, "owner membership", 'DELETE FROM auth.member WHERE "userId" = $1', [cleanupOwnerId]);
      await cleanupQuery(pool, "owner account", 'DELETE FROM auth."user" WHERE "id" = $1', [cleanupOwnerId]);
    }
  } finally {
    await pool.end();
  }
  if (cleanupErrors.length > 0) {
    throw new Error("QA-009 cleanup did not complete: " + cleanupErrors.join(", "));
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
    console.error("QA-009 cleanup also failed while preserving the original test failure:", cleanupError);
  } else {
    primaryError = cleanupError;
  }
}

if (primaryError) throw primaryError;
console.log("Cross-browser project and feature-flag lifecycle passed in Chromium, Firefox and WebKit.");
