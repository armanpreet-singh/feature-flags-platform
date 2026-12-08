import assert from "node:assert/strict";
import { readFile, realpath } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const expectedPlaywrightVersion = "1.65.2";
const baseUrl = new URL(process.env.AUTH_TEST_BASE_URL ?? "");
const email = process.env.OPERATIONS_OPERATOR_TEST_EMAIL ?? "";
const password = process.env.OPERATIONS_OPERATOR_TEST_PASSWORD ?? "";
const token = process.env.OPS_DASHBOARD_API_METRICS_TOKEN ?? "";

function timeoutFromEnvironment(name, fallback) {
  const configured = process.env[name];
  if (configured === undefined || configured === "") return fallback;
  const timeout = Number(configured);
  assert.ok(
    Number.isSafeInteger(timeout) && timeout >= 1_000 && timeout <= 120_000,
    name + " must be an integer between 1000 and 120000 milliseconds",
  );
  return timeout;
}

const formHydrationTimeoutMs = timeoutFromEnvironment("OPERATIONS_FORM_HYDRATION_TIMEOUT_MS", 15_000);
const signInRedirectTimeoutMs = timeoutFromEnvironment("OPERATIONS_SIGN_IN_REDIRECT_TIMEOUT_MS", 60_000);
const dashboardHeadingTimeoutMs = timeoutFromEnvironment("OPERATIONS_DASHBOARD_HEADING_TIMEOUT_MS", 30_000);

assert.equal(baseUrl.protocol, "http:", "Configured metrics browser smoke must use the disposable local HTTP origin");
assert.ok(
  ["127.0.0.1", "localhost", "::1"].includes(baseUrl.hostname),
  "Configured metrics browser smoke must not navigate to a public host",
);
assert.match(email, /^[^@\s]+@example\.test$/u);
assert.ok(password.length >= 12 && password.length <= 128);
assert.match(token, /^[A-Za-z0-9._~-]{32,256}$/u, "The CI-only metrics token must match the API token format");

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
  if (!message.startsWith(prefix) || !message.endsWith(suffix)) return false;
  const resource = message.slice(prefix.length, -suffix.length);
  return resource === "__nextjs_original-stack-frames" || resource.startsWith("operations?_rsc=");
}

function numericDisplayValue(value, label) {
  assert.match(value, /^\d[\d,]*(?:\.\d+)?$/u, label + " must render a numeric aggregate");
  return Number(value.replace(/,/gu, ""));
}

for (const { name, browserType } of browserEngines) {
  const browser = await browserType.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const pageErrors = [];
    const browserRequests = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      const headers = request.headers();
      if (
        url.pathname === "/metrics" ||
        url.toString().includes(token) ||
        Object.values(headers).some((value) => value.includes(token))
      ) {
        browserRequests.push(url.toString());
      }
    });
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
      timeout: formHydrationTimeoutMs,
    });
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    await page.locator('form.auth-form button[type="submit"]').click();
    await page.waitForURL(
      (url) => url.pathname === "/operations",
      { timeout: signInRedirectTimeoutMs, waitUntil: "domcontentloaded" },
    );

    const operationsResponse = await page.goto(new URL("/operations", baseUrl).toString(), {
      waitUntil: "domcontentloaded",
    });
    assert.equal(operationsResponse?.status(), 200, name + " allowlisted operator did not receive the operations dashboard");
    await page.getByRole("heading", { name: "Operations overview" }).waitFor({
      state: "visible",
      timeout: dashboardHeadingTimeoutMs,
    });
    assert.equal(
      await page.locator(".operations-metrics-status").innerText(),
      "Available",
      name + " did not render the configured metrics state",
    );
    assert.equal(
      await page.locator(".operations-status-healthy").count(),
      2,
      name + " did not keep both API health checks healthy",
    );

    const renderedMetrics = await page.locator(".dashboard-analytics-metric").evaluateAll((nodes) =>
      nodes.map((node) => ({
        label: node.querySelector("dt")?.textContent?.trim() ?? "",
        value: node.querySelector("dd")?.textContent?.trim() ?? "",
      })),
    );
    assert.equal(renderedMetrics.length, 5, name + " did not render all five aggregate metric fields");
    const metricValues = Object.fromEntries(renderedMetrics.map(({ label, value }) => [label, value]));
    // The first post-sign-in /operations navigation above completes both API
    // health probes. This reload observes a later snapshot after those requests
    // have completed and entered the process-local counter.
    const requestCount = numericDisplayValue(metricValues["Requests since process start"], "Request count");
    numericDisplayValue(metricValues["HTTP 5xx responses"], "HTTP 5xx count");
    numericDisplayValue(metricValues["Active requests at scrape"], "Active request gauge");
    assert.ok(requestCount > 0, name + " did not aggregate the completed API health probes");
    assert.match(metricValues["5xx share of requests"], /^(?:—|\d+(?:\.\d{2})?%)$/u);
    assert.match(metricValues["Estimated p95 upper bucket"], /^(?:> 5 s|Not available|\d+(?:\.\d+)? (?:ms|s))$/u);

    const dashboardText = await page.locator("body").innerText();
    const dashboardHtml = await page.content();
    assert.match(dashboardText, /Counts are process-local lifetime counters/);
    assert.doesNotMatch(
      dashboardText,
      /http_server_requests_total|http_server_request_duration_seconds_bucket|http_server_active_requests|http_route=|http_request_method=/i,
    );
    assert.doesNotMatch(
      dashboardHtml,
      /http_server_requests_total|http_server_request_duration_seconds_bucket|http_server_active_requests|http_route=|http_request_method=/i,
    );
    assert.equal(dashboardText.includes(token), false, name + " rendered the server-side scrape token");
    assert.equal(dashboardHtml.includes(token), false, name + " serialized the server-side scrape token");
    assert.doesNotMatch(dashboardText, /Bearer\s+[^\s]+/i);
    assert.deepEqual(browserRequests, [], name + " sent the metrics endpoint or scrape token to the browser");
    assert.deepEqual(pageErrors, [], name + " reported uncaught page errors: " + pageErrors.join("; "));
    console.log(name + ": configured metrics aggregate rendering and server-only credential isolation passed");
    await context.close();
    console.log(name + ": complete");
  } finally {
    await browser.close();
  }
}
