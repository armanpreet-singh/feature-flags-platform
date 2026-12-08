import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { realpath } from "node:fs/promises";

const expectedPlaywrightVersion = "1.65.2";
const baseUrl = new URL(process.env.AUTH_TEST_BASE_URL ?? "");
const email = process.env.OPERATIONS_OPERATOR_TEST_EMAIL ?? "";
const password = process.env.OPERATIONS_OPERATOR_TEST_PASSWORD ?? "";
assert.equal(baseUrl.protocol, "http:", "Operations browser smoke must use the disposable local HTTP origin");
assert.ok(
  ["127.0.0.1", "localhost", "::1"].includes(baseUrl.hostname),
  "Operations browser smoke must not navigate to a public host",
);
assert.match(email, /^[^@\s]+@example\.test$/u);
assert.ok(password.length >= 12 && password.length <= 128);

const cliPath = process.env.PLAYWRIGHT_CLI;
assert.equal(typeof cliPath, "string", "PLAYWRIGHT_CLI must point to the pinned Playwright executable");
const playwrightRoot = dirname(await realpath(cliPath));
const manifest = JSON.parse(await (await import("node:fs/promises")).readFile(join(playwrightRoot, "package.json"), "utf8"));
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
  if (!message.startsWith(prefix) || !message.endsWith(suffix)) return false;
  const resource = message.slice(prefix.length, -suffix.length);
  return resource === "__nextjs_original-stack-frames" || resource.startsWith("operations?_rsc=");
}

for (const { name, browserType } of browserEngines) {
  const browser = await browserType.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (error) => {
      if (name === "WebKit" && isKnownWebKitNextDevAccessControlDiagnostic(error.message, baseUrl.host)) return;
      pageErrors.push(error.message);
    });

    const signInResponse = await page.goto(
      new URL("/sign-in?callbackURL=%2Foperations", baseUrl).toString(),
      { waitUntil: "domcontentloaded" },
    );
    assert.equal(signInResponse?.status(), 200, name + " could not open the sign-in page");
    await page.locator('form.auth-form[data-hydrated="true"]').waitFor({
      state: "visible",
      timeout: 15_000,
    });
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    await page.locator('form.auth-form button[type="submit"]').click();
    await page.waitForURL(
      (url) => url.pathname === "/operations",
      { timeout: 60_000, waitUntil: "domcontentloaded" },
    );

    const operationsResponse = await page.goto(new URL("/operations", baseUrl).toString(), {
      waitUntil: "domcontentloaded",
    });
    assert.equal(
      operationsResponse?.status(),
      200,
      name + " allowlisted operator did not receive the operations dashboard",
    );
    await page.getByRole("heading", { name: "Operations overview" }).waitFor({
      state: "visible",
      timeout: 30_000,
    });

    assert.equal(
      await page.locator(".operations-card .operations-status-healthy").count(),
      2,
      name + " did not display healthy API liveness and readiness checks",
    );
    assert.equal(
      await page.locator(".operations-metrics-status").innerText(),
      "Not configured",
      name + " did not preserve the unconfigured metrics state",
    );
    const dashboardText = await page.locator("body").innerText();
    assert.match(dashboardText, /API liveness/);
    assert.match(dashboardText, /API readiness/);
    assert.match(dashboardText, /HTTP metrics/);
    assert.match(dashboardText, /Metrics are not available/);
    assert.doesNotMatch(dashboardText, /OPS_DASHBOARD_API_METRICS_TOKEN|Bearer\s+[^\s]+/i);
    assert.deepEqual(pageErrors, [], name + " reported uncaught page errors: " + pageErrors.join("; "));
    await context.close();
    console.log(name + ": allowlisted operator dashboard, healthy API checks and unconfigured metrics state passed");
  } finally {
    await browser.close();
  }
}
