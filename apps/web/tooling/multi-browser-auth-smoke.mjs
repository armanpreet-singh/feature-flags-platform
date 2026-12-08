import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { verifyAccountEmail } from "./email-verification-fixture.mjs";
import { readFile, realpath } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const expectedPlaywrightVersion = "1.65.2";
const baseUrl = new URL(process.env.MULTI_BROWSER_BASE_URL ?? "http://127.0.0.1:4317");
const databaseUrl = process.env.DATABASE_URL;
assert.ok(databaseUrl, "DATABASE_URL must point at disposable CI PostgreSQL");
assert.equal(baseUrl.protocol, "http:", "Cross-browser smoke must use the disposable local HTTP origin");
assert.ok(
  ["127.0.0.1", "localhost", "::1"].includes(baseUrl.hostname),
  "Cross-browser smoke must not navigate to a public host",
);

const cliPath = process.env.PLAYWRIGHT_CLI;
assert.equal(typeof cliPath, "string", "PLAYWRIGHT_CLI must point to the pinned Playwright executable");
const playwrightRoot = dirname(await realpath(cliPath));
const manifest = JSON.parse(await readFile(join(playwrightRoot, "package.json"), "utf8"));
assert.equal(manifest.name, "playwright");
assert.equal(manifest.version, expectedPlaywrightVersion, "Playwright must remain exact-pinned");
const { chromium, firefox, webkit } = await import(
  pathToFileURL(join(playwrightRoot, "index.mjs")).href
);

const browserEngines = [
  { name: "Chromium", browserType: chromium },
  { name: "Firefox", browserType: firefox },
  { name: "WebKit", browserType: webkit },
];

function isKnownWebKitNextDevAccessControlDiagnostic(message, host) {
  const prefix = "/" + host + "/";
  const suffix = " due to access control checks.";
  if (!message.startsWith(prefix) || !message.endsWith(suffix)) {
    return false;
  }

  const resource = message.slice(prefix.length, -suffix.length);
  return (
    resource === "__nextjs_original-stack-frames" ||
    resource.startsWith("profile?_rsc=")
  );
}

async function runAuthenticationJourney(name, browserType, pool) {
  const browser = await browserType.launch({ headless: true });
  const pageErrors = [];
  const ignoredDevDiagnostics = [];
  const requestFailures = [];
  const authResponses = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => {
      if (
        name === "WebKit" &&
        isKnownWebKitNextDevAccessControlDiagnostic(error.message, baseUrl.host)
      ) {
        ignoredDevDiagnostics.push(error.message);
        return;
      }
      pageErrors.push(error.message);
    });
    page.on("requestfailed", (request) => {
      requestFailures.push(
        request.method() + " " + request.url() + ": " + (request.failure()?.errorText ?? "unknown failure"),
      );
    });
    page.on("response", (response) => {
      if (response.url().includes("/api/auth/")) {
        authResponses.push(response.status() + " " + response.url());
      }
    });

    const protectedResponse = await page.goto(
      new URL("/dashboard/approvals", baseUrl).toString(),
      { waitUntil: "domcontentloaded" },
    );
    assert.equal(protectedResponse?.status(), 200, name + " could not load the protected-route redirect");
    await page.waitForURL(
      (url) => url.pathname === "/sign-in",
      { timeout: 60_000, waitUntil: "domcontentloaded" },
    );

    const redirect = new URL(page.url());
    assert.equal(
      redirect.searchParams.get("callbackURL"),
      "/dashboard/approvals",
      name + " did not preserve the protected destination",
    );
    const operationsAnonymousResponse = await page.goto(
      new URL("/operations", baseUrl).toString(),
      { waitUntil: "domcontentloaded" },
    );
    assert.equal(
      operationsAnonymousResponse?.status(),
      200,
      name + " could not load the anonymous operations redirect",
    );
    await page.waitForURL(
      (url) => url.pathname === "/sign-in",
      { timeout: 60_000, waitUntil: "domcontentloaded" },
    );
    const operationsRedirect = new URL(page.url());
    assert.equal(
      operationsRedirect.searchParams.get("callbackURL"),
      "/operations",
      name + " did not preserve the operations sign-in destination",
    );
    await page.locator('form.auth-form[data-hydrated="true"]').waitFor({ state: "visible", timeout: 15_000 });
    await page.locator('input[name="email"]').waitFor({ state: "visible" });
    await page.locator('input[name="password"]').waitFor({ state: "visible" });

    const email = "qa-cross-browser-" + randomUUID() + "@example.test";
    const password = "Cross-Browser-E2E-Password-123";
    await page.goto(new URL("/sign-up", baseUrl).toString(), {
      waitUntil: "domcontentloaded",
    });
    await page.waitForLoadState("networkidle");
    await page.locator('form.auth-form[data-hydrated="true"]').waitFor({ state: "visible", timeout: 15_000 });
    await page.locator('input[name="confirmPassword"]').waitFor({ state: "visible" });
    await page.locator('input[name="name"]').fill("Cross-browser QA User");
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    await page.locator('input[name="confirmPassword"]').fill(password);
    await page.locator('form button[type="submit"]').click();
    try {
      await page.waitForURL(
        (url) => url.pathname === "/sign-in" && url.searchParams.get("registered") === "1",
        { timeout: 60_000, waitUntil: "domcontentloaded" },
      );
    } catch (error) {
      console.error(
        name + " registration diagnostics: " + JSON.stringify({
          url: page.url(),
          emailInputValue: await page.locator('input[name="email"]').inputValue(),
          body: (await page.locator("body").innerText()).slice(0, 1_500),
          pageErrors,
          requestFailures,
          authResponses,
        }),
      );
      throw error;
    }
    assert.match(await page.locator("body").innerText(), /If your registration was accepted/);

    const createdUser = await pool.query(
      'SELECT "id" FROM auth."user" WHERE "email" = $1 LIMIT 1',
      [email],
    );
    assert.equal(createdUser.rowCount, 1, name + " registration was not persisted");
    const verificationDestination = await verifyAccountEmail({
      baseUrl,
      email,
      userId: createdUser.rows[0].id,
      secret: process.env.BETTER_AUTH_SECRET,
    });
    assert.equal(verificationDestination.pathname, "/email-verified");
    const verifiedPage = await page.goto(new URL(
      verificationDestination.pathname + verificationDestination.search,
      baseUrl,
    ).toString(), { waitUntil: "domcontentloaded" });
    assert.equal(verifiedPage?.status(), 200);
    assert.match(await page.locator("body").innerText(), /Email verified/);

    await page.goto(new URL("/sign-in?callbackURL=%2Fprofile", baseUrl).toString(), {
      waitUntil: "domcontentloaded",
    });
    await page.waitForLoadState("networkidle");
    await page.locator('form.auth-form[data-hydrated="true"]').waitFor({ state: "visible", timeout: 15_000 });
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    await page.locator('form button[type="submit"]').click();
    try {
      await page.waitForURL(
        (url) => url.pathname === "/profile",
        { timeout: 60_000, waitUntil: "domcontentloaded" },
      );
    } catch (error) {
      console.error(
        name + " sign-in diagnostics: " + JSON.stringify({
          url: page.url(),
          body: (await page.locator("body").innerText()).slice(0, 1_500),
          pageErrors,
          requestFailures,
          authResponses,
        }),
      );
      throw error;
    }

    const profileText = await page.locator("body").innerText();
    assert.match(profileText, /Your profile/);
    assert.ok(profileText.includes(email), name + " profile did not show the registered account");

    const operationsDeniedResponse = await page.goto(
      new URL("/operations", baseUrl).toString(),
      { waitUntil: "domcontentloaded" },
    );
    assert.equal(
      operationsDeniedResponse?.status(),
      404,
      name + " non-operator account could access the operations dashboard",
    );
    const operationsDeniedText = await page.locator("body").innerText();
    assert.doesNotMatch(
      operationsDeniedText,
      /Operations overview|API liveness|API readiness|HTTP metrics/,
      name + " received protected operations dashboard content",
    );
    assert.deepEqual(pageErrors, [], name + " reported uncaught page errors: " + pageErrors.join("; "));

    if (ignoredDevDiagnostics.length > 0) {
      console.log(
        name + ": ignored " + ignoredDevDiagnostics.length +
          " narrowly scoped Next.js development-server access-control diagnostic(s)",
      );
    }
    console.log(
      name + ": protected-route redirect, registration, sign-in and authenticated profile passed",
    );
  } finally {
    await browser.close();
  }
}

const pool = new Pool({ connectionString: databaseUrl, max: 2, connectionTimeoutMillis: 5_000 });
try {
  for (const engine of browserEngines) {
    await runAuthenticationJourney(engine.name, engine.browserType, pool);
  }
} finally {
  await pool.end();
}

console.log("Cross-browser verified-email authentication smoke passed in Chromium, Firefox and WebKit.");
