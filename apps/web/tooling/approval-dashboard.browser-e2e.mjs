import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { verifyAccountEmail } from "./email-verification-fixture.mjs";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const baseUrl = new URL(process.env.APPROVAL_BROWSER_BASE_URL ?? "http://127.0.0.1:4317");
assert.equal(baseUrl.protocol, "http:", "Browser E2E must use the disposable local HTTP origin");
assert.ok(["127.0.0.1", "localhost", "::1"].includes(baseUrl.hostname), "Browser E2E must not navigate to a public host");
assert.equal(typeof WebSocket, "function", "Node.js must provide the built-in WebSocket client");

function createDevToolsClient(socket) {
  let nextId = 0;
  const pending = new Map();
  const listeners = new Map();

  socket.addEventListener("message", (event) => {
    let message;
    try {
      message = JSON.parse(String(event.data));
    } catch {
      return;
    }

    if (typeof message.id === "number") {
      const request = pending.get(message.id);
      if (!request) return;
      pending.delete(message.id);
      clearTimeout(request.timeout);
      if (message.error) {
        request.reject(new Error("Chrome DevTools command failed: " + request.method));
      } else {
        request.resolve(message.result ?? {});
      }
      return;
    }

    if (typeof message.method === "string") {
      for (const listener of listeners.get(message.method) ?? []) {
        listener(message.params ?? {});
      }
    }
  });

  socket.addEventListener("close", () => {
    for (const request of pending.values()) {
      clearTimeout(request.timeout);
      request.reject(new Error("Chrome DevTools connection closed"));
    }
    pending.clear();
  });

  return {
    socket,
    send(method, params = {}) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          pending.delete(id);
          reject(new Error("Timed out waiting for Chrome DevTools command: " + method));
        }, 30_000);
        pending.set(id, { resolve, reject, timeout, method });
        try {
          socket.send(JSON.stringify({ id, method, params }));
        } catch {
          clearTimeout(timeout);
          pending.delete(id);
          reject(new Error("Could not send Chrome DevTools command: " + method));
        }
      });
    },
    waitForEvent(method, timeoutMs = 45_000) {
      return new Promise((resolve, reject) => {
        const handlers = listeners.get(method) ?? new Set();
        const handler = (params) => {
          handlers.delete(handler);
          clearTimeout(timeout);
          resolve(params);
        };
        const timeout = setTimeout(() => {
          handlers.delete(handler);
          reject(new Error("Timed out waiting for browser event: " + method));
        }, timeoutMs);
        handlers.add(handler);
        listeners.set(method, handlers);
      });
    },
    async evaluate(expression) {
      const response = await this.send("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise: true,
        userGesture: true,
      });
      if (response.exceptionDetails) {
        const description = response.exceptionDetails.exception?.description ?? "unknown page exception";
        throw new Error("Browser page evaluation failed: " + description.slice(0, 500));
      }
      return response.result?.value;
    },
  };
}

async function waitFor(condition, label, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const result = await condition();
      if (result) return result;
    } catch {
      // A navigation can briefly replace the active page execution context.
    }
    await delay(150);
  }
  throw new Error("Timed out waiting for browser condition: " + label);
}

async function main() {
  const chromeExecutable = process.env.CHROME_BIN ?? "google-chrome";
  const profileDirectory = await mkdtemp(join(tmpdir(), "feature-flags-approval-e2e-"));
  const chrome = spawn(chromeExecutable, [
    "--headless=new",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--remote-debugging-port=0",
    "--remote-allow-origins=*",
    "--user-data-dir=" + profileDirectory,
    "about:blank",
  ], { stdio: "ignore" });

  let client;
  let fixtureDatabase;
  let authFixtureDatabase;
  try {
    const activePortPath = join(profileDirectory, "DevToolsActivePort");
    const activePort = await waitFor(async () => {
      if (chrome.exitCode !== null) throw new Error("Chrome exited before DevTools became ready");
      try {
        const lines = (await readFile(activePortPath, "utf8")).trim().split(/\r?\n/);
        const port = Number(lines[0]);
        return Number.isInteger(port) && port > 0 ? port : null;
      } catch {
        return null;
      }
    }, "Chrome DevTools endpoint", 25_000);

    const debugOrigin = "http://127.0.0.1:" + activePort;
    const targetResponse = await fetch(debugOrigin + "/json/new?about:blank", { method: "PUT" });
    assert.equal(targetResponse.status, 200, "Chrome did not create a browser tab");
    const target = await targetResponse.json();
    assert.equal(typeof target.webSocketDebuggerUrl, "string");

    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Timed out connecting to Chrome DevTools")), 10_000);
      socket.addEventListener("open", () => {
        clearTimeout(timeout);
        resolve();
      }, { once: true });
      socket.addEventListener("error", () => {
        clearTimeout(timeout);
        reject(new Error("Could not connect to Chrome DevTools"));
      }, { once: true });
    });

    client = createDevToolsClient(socket);
    await client.send("Page.enable");
    await client.send("Runtime.enable");

    const navigate = async (path) => {
      const loaded = client.waitForEvent("Page.loadEventFired");
      const result = await client.send("Page.navigate", { url: new URL(path, baseUrl).toString() });
      if (result.errorText) throw new Error("Browser navigation failed");
      await loaded;
      await waitFor(() => client.evaluate("document.readyState === 'complete'"), "document load for " + path);
    };

    const waitForHydration = async (selector) => {
      const expression =
        "(() => {" +
        "const element = document.querySelector(" + JSON.stringify(selector) + ");" +
        "return Boolean(element && Object.keys(element).some((key) => key.startsWith('__reactProps$')));" +
        "})()";
      await waitFor(
        () => client.evaluate(expression),
        "React hydration for " + selector,
        30_000,
      );
    };

    const fill = async (selector, value) => {
      await waitForHydration(selector);
      const expression =
        "(() => {" +
        "const input = document.querySelector(" + JSON.stringify(selector) + ");" +
        "if (!(input instanceof HTMLInputElement)) return false;" +
        "const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;" +
        "if (!setter) return false;" +
        "input.focus();" +
        "setter.call(input, " + JSON.stringify(value) + ");" +
        "input.dispatchEvent(new Event('input', { bubbles: true }));" +
        "input.dispatchEvent(new Event('change', { bubbles: true }));" +
        "return true;" +
        "})()";
      assert.equal(await client.evaluate(expression), true, "Expected browser form field was not found");
    };

    const click = async (selector) => {
      await waitForHydration(selector);
      const expression =
        "(() => { const element = document.querySelector(" + JSON.stringify(selector) +
        "); if (!element) return false; element.click(); return true; })()";
      assert.equal(await client.evaluate(expression), true, "Expected browser control was not found");
    };

    const clickCheckbox = async (selector) => {
      await waitForHydration(selector);
      const bounds = await client.evaluate(
        "(() => {" +
        "const element = document.querySelector(" + JSON.stringify(selector) + ");" +
        "if (!(element instanceof HTMLInputElement) || element.type !== 'checkbox') return null;" +
        "element.scrollIntoView({ block: 'center', inline: 'center' });" +
        "const rect = element.getBoundingClientRect();" +
        "return rect.width > 0 && rect.height > 0 &&" +
        " rect.left >= 0 && rect.right <= window.innerWidth &&" +
        " rect.top >= 0 && rect.bottom <= window.innerHeight" +
        " ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }" +
        " : null;" +
        "})()",
      );
      assert.ok(bounds, "Expected visible browser checkbox was not found");
      await client.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: bounds.x, y: bounds.y });
      await client.send("Input.dispatchMouseEvent", {
        type: "mousePressed",
        x: bounds.x,
        y: bounds.y,
        button: "left",
        clickCount: 1,
      });
      await client.send("Input.dispatchMouseEvent", {
        type: "mouseReleased",
        x: bounds.x,
        y: bounds.y,
        button: "left",
        clickCount: 1,
      });
    };


    const fillTextarea = async (selector, value) => {
      await waitForHydration(selector);
      const expression =
        "(() => {" +
        "const input = document.querySelector(" + JSON.stringify(selector) + ");" +
        "if (!(input instanceof HTMLTextAreaElement)) return false;" +
        "const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;" +
        "if (!setter) return false;" +
        "input.focus();" +
        "setter.call(input, " + JSON.stringify(value) + ");" +
        "input.dispatchEvent(new Event('input', { bubbles: true }));" +
        "input.dispatchEvent(new Event('change', { bubbles: true }));" +
        "return true;" +
        "})()";
      assert.equal(await client.evaluate(expression), true, "Expected browser text area was not found");
    };

    const bodyText = () => client.evaluate("document.body?.innerText ?? ''");
    const email = "qa-" + randomUUID() + "@example.test";
    const password = "Browser-E2E-Password-123";
    const personName = "Approval Browser Owner";
    const organizationName = "Browser QA " + randomUUID().slice(0, 8);
    const organizationSlug = "browser-qa-" + randomUUID().slice(0, 10);

    authFixtureDatabase = new Pool({
      connectionString: process.env.AUTH_DATABASE_URL,
      max: 1,
      connectionTimeoutMillis: 5_000,
    });

    // A fresh browser profile must not have access to a protected approval route.
    await navigate("/dashboard/approvals");
    await waitFor(() => client.evaluate("location.pathname === '/sign-in'"), "signed-out approval route redirect");
    assert.match(
      await client.evaluate("location.search"),
      /callbackURL=%2Fdashboard%2Fapprovals/,
      "The sign-in redirect must retain the protected destination",
    );

    // Register via the real UI. Registration deliberately does not auto-sign-in.
    await navigate("/sign-up");
    await waitFor(
      () => client.evaluate("document.querySelector('input[name=\"confirmPassword\"]') !== null"),
      "registration form",
    );
    await fill('input[name="name"]', personName);
    await fill('input[name="email"]', email);
    await fill('input[name="password"]', password);
    await fill('input[name="confirmPassword"]', password);
    await click('form button[type="submit"]');
    await waitFor(
      () => client.evaluate("location.pathname === '/sign-in' && new URLSearchParams(location.search).get('registered') === '1'"),
      "registration confirmation redirect",
    );
    assert.match(await bodyText(), /If your registration was accepted/);
    const ownerAccount = await authFixtureDatabase.query(
      'SELECT "id" FROM auth."user" WHERE "email" = $1',
      [email],
    );
    assert.equal(ownerAccount.rowCount, 1, "The browser owner account was not persisted");
    await verifyAccountEmail({
      baseUrl,
      email,
      userId: ownerAccount.rows[0].id,
      secret: process.env.BETTER_AUTH_SECRET,
    });

    // Register a second test account. It will be an admin member of the new
    // organization so the real API's quorum validation has another eligible
    // approver when the owner saves policy. Registration does not change the
    // browser's signed-out state.
    const secondaryAdminEmail = "qa-admin-" + randomUUID() + "@example.test";
    await navigate("/sign-up");
    await waitFor(
      () => client.evaluate("document.querySelector('input[name=\"confirmPassword\"]') !== null"),
      "secondary admin registration form",
    );
    await fill('input[name="name"]', "Approval Browser Admin");
    await fill('input[name="email"]', secondaryAdminEmail);
    await fill('input[name="password"]', password);
    await fill('input[name="confirmPassword"]', password);
    await click('form button[type="submit"]');
    await waitFor(
      () => client.evaluate("location.pathname === '/sign-in' && new URLSearchParams(location.search).get('registered') === '1'"),
      "secondary admin registration confirmation",
    );
    const secondaryOwnerAccount = await authFixtureDatabase.query(
      'SELECT "id" FROM auth."user" WHERE "email" = $1',
      [secondaryAdminEmail],
    );
    assert.equal(secondaryOwnerAccount.rowCount, 1, "The browser secondary admin account was not persisted");
    await verifyAccountEmail({
      baseUrl,
      email: secondaryAdminEmail,
      userId: secondaryOwnerAccount.rows[0].id,
      secret: process.env.BETTER_AUTH_SECRET,
    });

    // Sign in explicitly as the first account and verify the protected profile session from the server.
    await navigate("/sign-in?callbackURL=%2Fprofile");
    await fill('input[name="email"]', email);
    await fill('input[name="password"]', password);
    await click('form button[type="submit"]');
    const signInState = await waitFor(
      async () => {
        const serialized = await client.evaluate(
          "JSON.stringify({" +
          "pathname: location.pathname," +
          "search: location.search," +
          "alerts: Array.from(document.querySelectorAll('[role=alert]')).map((node) => node.textContent?.trim()).filter(Boolean)," +
          "body: document.body?.innerText?.slice(0, 1600) ?? ''" +
          "})",
        );
        const state = JSON.parse(serialized);
        return state.pathname === "/profile" || state.alerts.length > 0 ? state : null;
      },
      "successful sign-in or rendered authentication error",
      45_000,
    );
    assert.equal(
      signInState.pathname,
      "/profile",
      "Browser sign-in did not reach the protected profile: " + JSON.stringify(signInState),
    );
    await waitFor(async () => (await bodyText()).includes("Your profile"), "authenticated profile content");
    assert.ok((await bodyText()).includes(email), "The protected profile did not show the signed-in account");

    // Create and activate an organization through the authenticated browser workflow.
    await navigate("/organizations");
    await waitFor(
      () => client.evaluate("document.querySelector('.organization-create form') !== null"),
      "organization creation form",
    );
    await fill('input[autocomplete="organization"]', organizationName);
    await fill('input[autocomplete="off"]', organizationSlug);
    await click('.organization-create button[type="submit"]');
    await waitFor(
      async () => (await bodyText()).includes("Organization created. You are its owner."),
      "organization creation/activation confirmation",
      50_000,
    );
    await waitFor(
      async () => {
        const text = await bodyText();
        return text.includes(organizationName) && text.includes("Active");
      },
      "active organization in rendered list",
    );

    // Seed one additional admin membership in the disposable CI database.
    // The policy API requires another eligible owner/admin for its quorum;
    // this is a fixture only and never targets a shared or production database.
    const organizationId = await client.evaluate(
      "fetch('/api/organizations', { credentials: 'include' }).then(async (response) => {" +
      "if (!response.ok) return null;" +
      "const organizations = await response.json();" +
      "return organizations.find((organization) => organization.name === " + JSON.stringify(organizationName) + ")?.id ?? null;" +
      "})",
    );
    assert.equal(typeof organizationId, "string", "The newly created organization was not available to the authenticated session");

    // Exercise project and flag management through the real dashboard. These
    // records are created by the UI in disposable CI PostgreSQL, not inserted
    // by the test, so this covers the actual session-to-API mutation path.
    fixtureDatabase = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 1,
      connectionTimeoutMillis: 5_000,
    });
    const managedProjectName = "Browser Managed Project " + randomUUID().slice(0, 8);
    const managedProjectSlug = "browser-managed-" + randomUUID().slice(0, 10);
    const managedFlagKey = "browser-managed-" + randomUUID().slice(0, 10);
    const managedFlagInitialName = "Browser-managed flag";
    const managedFlagUpdatedName = "Browser-managed flag updated";
    const managedFlagInitialDescription = "Created through the authenticated dashboard browser flow.";
    const managedFlagUpdatedDescription = "Updated through the authenticated dashboard browser flow.";

    await navigate("/dashboard");
    await waitFor(
      () => client.evaluate("document.querySelector(" + JSON.stringify('.dashboard-layout aside .dashboard-create form input[name="name"]') + ") !== null"),
      "project creation form",
    );
    await fill('.dashboard-layout aside .dashboard-create form input[name="name"]', managedProjectName);
    await fill('.dashboard-layout aside .dashboard-create form input[name="slug"]', managedProjectSlug);
    await click(".dashboard-layout aside .dashboard-create form button[type=submit]");
    await waitFor(
      () => client.evaluate("document.querySelector('.dashboard-layout aside .dashboard-create form [role=status] a') !== null"),
      "project creation success and open-project link",
    );
    const managedProjectHref = await client.evaluate(
      "document.querySelector('.dashboard-layout aside .dashboard-create form [role=status] a')?.getAttribute('href') ?? null",
    );
    assert.equal(typeof managedProjectHref, "string", "Project creation did not return its dashboard link");
    const managedProjectId = new URL(managedProjectHref, baseUrl).searchParams.get("projectId");
    assert.equal(typeof managedProjectId, "string", "The created project ID was missing from its dashboard link");
    const createdProject = await fixtureDatabase.query(
      "SELECT id, name, slug, archived_at FROM public.project WHERE id = $1 AND organization_id = $2",
      [managedProjectId, organizationId],
    );
    assert.equal(createdProject.rowCount, 1, "The project created through the UI must be persisted for the active organization");
    assert.equal(createdProject.rows[0].name, managedProjectName);
    assert.equal(createdProject.rows[0].slug, managedProjectSlug);
    assert.equal(createdProject.rows[0].archived_at, null, "A newly created project must be active");

    await navigate(managedProjectHref);
    await waitFor(
      () => client.evaluate("document.querySelector(" + JSON.stringify('section[aria-labelledby="flag-create-title"] form input[name="key"]') + ") !== null"),
      "feature-flag creation form for the new project",
    );
    await fill('section[aria-labelledby="flag-create-title"] form input[name="key"]', managedFlagKey);
    await fill('section[aria-labelledby="flag-create-title"] form input[name="name"]', managedFlagInitialName);
    await fillTextarea('section[aria-labelledby="flag-create-title"] form textarea[name="description"]', managedFlagInitialDescription);
    await click('section[aria-labelledby="flag-create-title"] form button[type="submit"]');
    await waitFor(
      () => client.evaluate("document.querySelector(" + JSON.stringify('section[aria-labelledby="flag-create-title"] [role=status]') + ")?.textContent?.includes('Feature flag created.') === true"),
      "feature-flag creation through the dashboard",
      50_000,
    );
    const createdFlag = await fixtureDatabase.query(
      "SELECT id, key, name, description, archived_at FROM public.feature_flag WHERE project_id = $1 AND key = $2",
      [managedProjectId, managedFlagKey],
    );
    assert.equal(createdFlag.rowCount, 1, "The browser-created flag must be persisted exactly once");
    const managedFlagId = createdFlag.rows[0].id;
    assert.equal(createdFlag.rows[0].name, managedFlagInitialName);
    assert.equal(createdFlag.rows[0].description, managedFlagInitialDescription);
    assert.equal(createdFlag.rows[0].archived_at, null);

    await click(".dashboard-flag-edit summary");
    await fill('.dashboard-flag-edit form input[name="name"]', managedFlagUpdatedName);
    await fillTextarea('.dashboard-flag-edit form textarea[name="description"]', managedFlagUpdatedDescription);
    await click('.dashboard-flag-edit form button[type="submit"]');
    await waitFor(
      () => client.evaluate("document.querySelector('.dashboard-flag-edit [role=status]')?.textContent?.includes('Feature flag details updated.') === true"),
      "feature-flag metadata update through the dashboard",
      50_000,
    );
    const updatedFlag = await fixtureDatabase.query(
      "SELECT name, description, archived_at FROM public.feature_flag WHERE id = $1 AND project_id = $2",
      [managedFlagId, managedProjectId],
    );
    assert.equal(updatedFlag.rowCount, 1);
    assert.equal(updatedFlag.rows[0].name, managedFlagUpdatedName);
    assert.equal(updatedFlag.rows[0].description, managedFlagUpdatedDescription);
    assert.equal(updatedFlag.rows[0].archived_at, null, "Editing metadata must not archive the flag");

    await click(".dashboard-archive-form button.dashboard-danger-submit");
    await waitFor(
      () => client.evaluate("document.querySelector('.dashboard-archive-confirmation button[type=submit]')?.textContent?.trim() === 'Confirm archive'"),
      "explicit feature-flag archive confirmation",
    );
    assert.equal(
      await client.evaluate("document.querySelector('.dashboard-archive-confirmation p')?.textContent?.includes(" + JSON.stringify(managedFlagKey) + ") === true"),
      true,
      "The archive confirmation must identify the flag key",
    );
    await click(".dashboard-archive-confirmation button[type=submit]");
    await waitFor(
      () => client.evaluate("new URLSearchParams(location.search).get('notice') === 'flag-archived'"),
      "feature-flag archive redirect",
      50_000,
    );
    await waitFor(
      () => client.evaluate("document.querySelector('.dashboard-flag-card') === null"),
      "archived feature flag removed from active dashboard results",
    );
    const archivedFlag = await fixtureDatabase.query(
      "SELECT id, key, archived_at FROM public.feature_flag WHERE id = $1 AND project_id = $2",
      [managedFlagId, managedProjectId],
    );
    assert.equal(archivedFlag.rowCount, 1, "Archiving must retain the feature-flag row");
    assert.equal(archivedFlag.rows[0].key, managedFlagKey);
    assert.ok(archivedFlag.rows[0].archived_at instanceof Date, "Archiving must persist an archive timestamp");

    // Archived keys remain reserved by the project's unique key constraint.
    await fill('section[aria-labelledby="flag-create-title"] form input[name="key"]', managedFlagKey);
    await fill('section[aria-labelledby="flag-create-title"] form input[name="name"]', "Attempted key reuse");
    await click('section[aria-labelledby="flag-create-title"] form button[type="submit"]');
    await waitFor(
      () => client.evaluate("document.querySelector(" + JSON.stringify('section[aria-labelledby="flag-create-title"] [role=alert]') + ")?.textContent?.includes('A feature flag with this key already exists in the project.') === true"),
      "archived feature-flag key remains reserved",
      50_000,
    );
    const retainedFlagCount = await fixtureDatabase.query(
      "SELECT COUNT(*)::int AS count FROM public.feature_flag WHERE project_id = $1 AND key = $2",
      [managedProjectId, managedFlagKey],
    );
    assert.equal(retainedFlagCount.rows[0].count, 1, "Reusing an archived key must not create a second flag");

    const secondaryUser = await authFixtureDatabase.query(
      'SELECT "id" FROM auth."user" WHERE "email" = $1',
      [secondaryAdminEmail],
    );
    assert.equal(secondaryUser.rowCount, 1, "The secondary admin account was not registered");
    await authFixtureDatabase.query(
      'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") VALUES ($1, $2, $3, $4, NOW())',
      [randomUUID(), organizationId, secondaryUser.rows[0].id, "admin"],
    );

    // Prepare a real project/flag/environment in disposable CI PostgreSQL so
    // the browser can submit configuration proposals through the dashboard UI.
    const lifecycleProjectId = randomUUID();
    const lifecycleEnvironmentId = randomUUID();
    const lifecycleFlagId = randomUUID();
    const lifecycleProjectName = "Approval Lifecycle " + randomUUID().slice(0, 8);
    const lifecycleProjectSlug = "qa-approval-" + randomUUID().slice(0, 8);
    const lifecycleEnvironmentName = "Production";
    const lifecycleEnvironmentKey = "production";
    const lifecycleFlagKey = "qa-approval-" + randomUUID().slice(0, 8);
    const fixtureConnection = await fixtureDatabase.connect();
    try {
      await fixtureConnection.query("BEGIN");
      await fixtureConnection.query(
        "INSERT INTO public.project (id, organization_id, name, slug, updated_at) VALUES ($1, $2, $3, $4, NOW())",
        [lifecycleProjectId, organizationId, lifecycleProjectName, lifecycleProjectSlug],
      );
      await fixtureConnection.query(
        "INSERT INTO public.environment (id, project_id, name, key, updated_at) VALUES ($1, $2, $3, $4, NOW())",
        [lifecycleEnvironmentId, lifecycleProjectId, lifecycleEnvironmentName, lifecycleEnvironmentKey],
      );
      await fixtureConnection.query(
        "INSERT INTO public.feature_flag (id, project_id, key, name, updated_at) VALUES ($1, $2, $3, $4, NOW())",
        [lifecycleFlagId, lifecycleProjectId, lifecycleFlagKey, "Approval lifecycle browser flag"],
      );
      await fixtureConnection.query(
        "INSERT INTO public.flag_environment_config (id, project_id, flag_id, environment_id, enabled, rollout_percentage, targeting, updated_at) VALUES ($1, $2, $3, $4, FALSE, 100, $5::jsonb, NOW())",
        [
          randomUUID(),
          lifecycleProjectId,
          lifecycleFlagId,
          lifecycleEnvironmentId,
          JSON.stringify({ rules: [], segments: [] }),
        ],
      );
      await fixtureConnection.query("COMMIT");
    } catch (error) {
      await fixtureConnection.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      fixtureConnection.release();
    }

    // Load the actual approval dashboard and enable delegation through the owner policy.
    await navigate("/dashboard/approvals");
    await waitFor(
      async () => {
        const text = await bodyText();
        return text.includes("Approval requests") &&
          text.includes("Approval policy") &&
          text.includes("Approval delegations") &&
          text.includes("Approval inbox");
      },
      "authenticated approval dashboard",
      50_000,
    );

    assert.equal(
      await client.evaluate("document.querySelector('input[aria-label=\"Allow approval delegation\"]')?.checked === false"),
      true,
      "Delegation must default to disabled for a new organization",
    );
    await clickCheckbox('input[aria-label="Allow approval delegation"]');
    await waitFor(
      () => client.evaluate("document.querySelector('input[name=\"approvalDelegationEnabled\"]')?.value === 'true'"),
      "controlled approval delegation policy value",
    );
    assert.equal(
      await client.evaluate("document.querySelector('input[aria-label=\"Allow approval delegation\"]')?.checked === true"),
      true,
      "The owner must be able to opt in to approval delegation",
    );
    await click('.dashboard-approval-policy-form button[type="submit"]');
    const policyResult = await waitFor(
      async () => {
        const serialized = await client.evaluate(
          "JSON.stringify({" +
          "pathname: location.pathname," +
          "delegationInput: document.querySelector('input[name=\"delegateEmail\"]') !== null," +
          "policyValue: document.querySelector('input[name=\"approvalDelegationEnabled\"]')?.value ?? null," +
          "alerts: Array.from(document.querySelectorAll('[role=alert]')).map((node) => node.textContent?.trim()).filter(Boolean)," +
          "statuses: Array.from(document.querySelectorAll('[role=status]')).map((node) => node.textContent?.trim()).filter(Boolean)," +
          "body: document.body?.innerText?.slice(0, 2400) ?? ''" +
          "})",
        );
        const state = JSON.parse(serialized);
        return state.delegationInput || state.alerts.length > 0 || state.statuses.length > 0 ? state : null;
      },
      "delegation controls or approval policy result",
      50_000,
    );
    assert.equal(
      policyResult.delegationInput,
      true,
      "Approval delegation opt-in did not reveal the grant form: " + JSON.stringify(policyResult),
    );
    assert.ok((await bodyText()).includes("Send delegation request"));

    // Submit a real configuration proposal through the dashboard. A canceled
    // request must leave the active configuration unchanged and appear only in
    // the Cancelled history filter.
    const lifecycleDashboardPath = "/dashboard?projectId=" + encodeURIComponent(lifecycleProjectId);
    const requestEnableSelector =
      'button[aria-label="Request enable for ' + lifecycleFlagKey + " in " + lifecycleEnvironmentName + '"]';
    await navigate(lifecycleDashboardPath);
    await waitFor(
      async () => {
        const pageText = await bodyText();
        return pageText.includes(lifecycleProjectName) &&
          pageText.includes(lifecycleFlagKey) &&
          pageText.includes(lifecycleEnvironmentName);
      },
      "seeded approval lifecycle flag on the dashboard",
    );
    await click(requestEnableSelector);
    await waitFor(
      async () => (await bodyText()).includes("Change request submitted."),
      "first configuration proposal submission",
      50_000,
    );
    const configurationAfterSubmission = await fixtureDatabase.query(
      "SELECT enabled FROM public.flag_environment_config WHERE flag_id = $1 AND environment_id = $2",
      [lifecycleFlagId, lifecycleEnvironmentId],
    );
    assert.equal(configurationAfterSubmission.rowCount, 1);
    assert.equal(
      configurationAfterSubmission.rows[0].enabled,
      false,
      "Submitting a proposal must not apply the configuration",
    );

    await navigate("/dashboard/approvals");
    await waitFor(
      async () =>
        (await bodyText()).includes("You submitted this request.") &&
        (await client.evaluate("document.querySelector('.dashboard-approval-card') !== null")),
      "requester sees their pending approval card",
    );
    await click(".dashboard-approval-card button.dashboard-danger-submit");
    await waitFor(
      async () => (await bodyText()).includes("Cancel this pending request?"),
      "requester cancellation confirmation",
    );
    await click(".dashboard-approval-cancel-confirmation button.dashboard-danger-submit");
    await waitFor(
      async () =>
        (await client.evaluate("new URLSearchParams(location.search).get('status') === 'cancelled'")) &&
        (await bodyText()).includes("Cancelled"),
      "cancelled approval history after requester confirmation",
      50_000,
    );
    assert.equal(
      await client.evaluate("document.querySelector('.dashboard-approval-card button.dashboard-danger-submit') === null"),
      true,
      "A cancelled request must not retain a requester cancellation action",
    );
    const cancelledConfiguration = await fixtureDatabase.query(
      "SELECT enabled FROM public.flag_environment_config WHERE flag_id = $1 AND environment_id = $2",
      [lifecycleFlagId, lifecycleEnvironmentId],
    );
    assert.equal(cancelledConfiguration.rowCount, 1);
    assert.equal(cancelledConfiguration.rows[0].enabled, false, "Cancellation must not apply the proposed configuration");

    // Submit the same target again, then let the distinct organization admin
    // approve it. The final vote must apply the proposal transactionally.
    await navigate(lifecycleDashboardPath);
    await waitFor(
      () => client.evaluate("document.querySelector(" + JSON.stringify(requestEnableSelector) + ") !== null"),
      "request-enable control after cancellation released the pending slot",
    );
    await click(requestEnableSelector);
    await waitFor(
      async () => (await bodyText()).includes("Change request submitted."),
      "replacement configuration proposal submission",
      50_000,
    );

    // The second account is an organization admin. Verify it can reach the
    // request-scoped approval inbox and delegation area, but owner-only policy
    // controls are not rendered for this role.
    await navigate("/profile");
    await waitFor(async () => (await bodyText()).includes(email), "owner profile before sign-out");
    await click("button.auth-submit");
    await waitFor(
      () => client.evaluate("location.pathname === '/sign-in'"),
      "owner sign-out before role switch",
    );

    await navigate("/sign-in?callbackURL=%2Fprofile");
    await fill('input[name="email"]', secondaryAdminEmail);
    await fill('input[name="password"]', password);
    await click('form button[type="submit"]');
    await waitFor(
      () => client.evaluate("location.pathname === '/profile'"),
      "admin sign-in redirect",
    );
    await waitFor(
      async () => (await bodyText()).includes(secondaryAdminEmail),
      "authenticated admin profile",
    );

    await navigate("/organizations");
    await waitFor(
      async () => (await bodyText()).includes(organizationName),
      "admin organization membership",
    );
    await click(".organization-switch");
    await waitFor(
      async () => {
        const text = await bodyText();
        return text.includes(organizationName) && text.includes("Active");
      },
      "admin activation of the organization",
    );

    await navigate("/dashboard/approvals");
    await waitFor(
      async () => {
        const text = await bodyText();
        return text.includes("Approval requests") &&
          text.includes("Approval delegations") &&
          text.includes("Approval inbox");
      },
      "admin approval inbox and delegation area",
      50_000,
    );
    assert.equal(
      await client.evaluate("document.querySelector('.dashboard-approval-card form button.dashboard-submit')?.textContent?.trim() === 'Approve'"),
      true,
      "The admin must receive an approval action for another member's pending request",
    );
    await click(".dashboard-approval-card form button.dashboard-submit");
    await waitFor(
      async () =>
        new URLSearchParams(await client.evaluate("location.search")).get("notice") === "decision-recorded" &&
        (await bodyText()).includes("Approved"),
      "admin approval decision and terminal history",
      50_000,
    );
    const approvedConfiguration = await fixtureDatabase.query(
      "SELECT enabled FROM public.flag_environment_config WHERE flag_id = $1 AND environment_id = $2",
      [lifecycleFlagId, lifecycleEnvironmentId],
    );
    assert.equal(approvedConfiguration.rowCount, 1);
    assert.equal(approvedConfiguration.rows[0].enabled, true, "The final independent approval must apply the requested configuration");

    const adminControls = await client.evaluate(
      `JSON.stringify({
        policyPanel: document.querySelector(".dashboard-approval-policy") !== null,
        policyForm: document.querySelector(".dashboard-approval-policy-form") !== null,
        delegationToggle: document.querySelector('input[aria-label="Allow approval delegation"]') !== null,
        delegationCreate: document.querySelector('input[name="delegateEmail"]') !== null
      })`,
    );
    const adminView = JSON.parse(adminControls);
    assert.equal(adminView.policyPanel, false, "An admin must not receive the owner-only approval policy panel");
    assert.equal(adminView.policyForm, false, "An admin must not receive the owner-only approval policy form");
    assert.equal(adminView.delegationToggle, false, "An admin must not receive the owner-only delegation opt-in");
    assert.equal(adminView.delegationCreate, true, "An admin should retain the allowed delegation-management controls");

    console.log("Browser E2E passed: authentication, organization and project creation, feature-flag create/edit/archive and reserved-key behavior, approval requester cancellation, independent admin approval, and owner/admin policy boundary.");

  } finally {
    try {
      await client?.send("Browser.close");
    } catch {
      // Chrome may already have closed the DevTools connection.
    }
    client?.socket.close();
    try {
      await fixtureDatabase?.end();
      await authFixtureDatabase?.end();
    } catch {
      // The disposable PostgreSQL service is torn down with the CI job.
    }

    if (chrome.exitCode === null && chrome.signalCode === null) {
      const exited = once(chrome, "exit").catch(() => []);
      chrome.kill("SIGTERM");
      const stopped = await Promise.race([
        exited.then(() => true),
        delay(5_000).then(() => false),
      ]);
      if (!stopped && chrome.exitCode === null && chrome.signalCode === null) {
        chrome.kill("SIGKILL");
        await Promise.race([exited, delay(5_000)]);
      }
    }

    try {
      await rm(profileDirectory, {
        recursive: true,
        force: true,
        maxRetries: 8,
        retryDelay: 200,
      });
    } catch (cleanupError) {
      console.error(
        "Chromium temporary profile cleanup failed: " +
          (cleanupError instanceof Error ? cleanupError.message : "unknown filesystem error"),
      );
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Approval dashboard browser E2E failed");
  process.exitCode = 1;
});