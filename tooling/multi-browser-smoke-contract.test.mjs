import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const [workflow, smokeRunner, browserRunner, approvalPolicyRunner, approvalLifecycleRunner] = await Promise.all([
  readFile(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8"),
  readFile(new URL("./smoke-apps.sh", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/multi-browser-auth-smoke.mjs", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/multi-browser-approval-policy-smoke.mjs", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/multi-browser-approval-lifecycle-smoke.mjs", import.meta.url), "utf8"),
]);

test("CI installs exact-pinned Playwright binaries for all supported engines", () => {
  assert.ok(
    workflow.includes(
      "npx --yes --package=playwright@1.65.2 -c 'playwright install --with-deps chromium firefox webkit'",
    ),
  );
  assert.match(workflow, /MULTI_BROWSER_E2E: "true"/);
  assert.match(workflow, /node --test \.\/tooling\/multi-browser-smoke-contract\.test\.mjs/);
});

test("the smoke runner keeps the deep Chromium journey and gates the new browser lane", () => {
  assert.match(smokeRunner, /APPROVAL_BROWSER_E2E:-false/);
  assert.match(smokeRunner, /approval-dashboard\.browser-e2e\.mjs/);
  assert.match(smokeRunner, /MULTI_BROWSER_E2E:-false/);
  assert.match(smokeRunner, /playwright@1\.65\.2/);
  assert.match(smokeRunner, /multi-browser-auth-smoke\.mjs/);
});

test("the cross-browser journey checks the protected route and authenticated profile", () => {
  assert.match(browserRunner, /expectedPlaywrightVersion = "1\.65\.2"/);
  assert.match(browserRunner, /\{ name: "Chromium", browserType: chromium \}/);
  assert.match(browserRunner, /\{ name: "Firefox", browserType: firefox \}/);
  assert.match(browserRunner, /\{ name: "WebKit", browserType: webkit \}/);
  assert.match(browserRunner, /dashboard\/approvals/);
  assert.match(browserRunner, /confirmPassword/);
  assert.match(browserRunner, /url\.pathname === "\/profile"/);
  assert.match(browserRunner, /pageErrors/);
  assert.ok(
    (browserRunner.match(/waitForLoadState\("networkidle"\)/g) ?? []).length >= 2,
    "registration and sign-in forms must wait for client hydration before input",
  );
  assert.match(browserRunner, /function isKnownWebKitNextDevAccessControlDiagnostic/);
  assert.match(browserRunner, /resource === "__nextjs_original-stack-frames"/);
  assert.match(browserRunner, /resource\.startsWith\("profile\?_rsc="/);
  assert.match(browserRunner, /name === "WebKit"/);
});

test("the cross-browser approval-policy smoke is wired into the disposable app harness", () => {
  assert.match(workflow, /MULTI_BROWSER_APPROVAL_POLICY_E2E: "true"/);
  assert.match(smokeRunner, /MULTI_BROWSER_APPROVAL_POLICY_E2E:-false/);
  assert.match(smokeRunner, /multi-browser-approval-policy-smoke\.mjs/);
  assert.match(approvalPolicyRunner, /expectedPlaywrightVersion = "1\.65\.2"/);
  assert.match(approvalPolicyRunner, /\{ name: "Chromium", browserType: chromium \}/);
  assert.match(approvalPolicyRunner, /\{ name: "Firefox", browserType: firefox \}/);
  assert.match(approvalPolicyRunner, /\{ name: "WebKit", browserType: webkit \}/);
  assert.match(approvalPolicyRunner, /dashboard\/approvals/);
  assert.match(approvalPolicyRunner, /async function signIn\(page, email\)[\s\S]*?await page\.waitForLoadState\("networkidle"\)/);
  assert.match(approvalPolicyRunner, /async function register\(page, name, email\)[\s\S]*?await page\.waitForLoadState\("networkidle"\)/);
  assert.match(approvalPolicyRunner, /api\/auth\/token/);
  assert.match(approvalPolicyRunner, /approval-requests\/policy/);
  assert.match(approvalPolicyRunner, /writeResponse\.status, 403/);
  assert.match(approvalPolicyRunner, /expectedPolicy/);
  const policySubmit = approvalPolicyRunner.indexOf('await page.locator(".dashboard-approval-policy-form button[type=\\\"submit\\\"]").click();');
  const policyConfirmation = approvalPolicyRunner.indexOf('await page.getByText(/Approval policy saved\\\\./).waitFor({ state: "visible", timeout: 30_000 });');
  const persistedPolicyCheck = approvalPolicyRunner.indexOf("await waitForOwnerPolicy(pool, expectedPolicy);");
  assert.ok(policySubmit >= 0 && policyConfirmation > policySubmit && persistedPolicyCheck > policyConfirmation,
    "the policy smoke must await its completed server-action confirmation before leaving the page or checking persistence");
  assert.match(approvalPolicyRunner, /if \(accountsRegistered\) return/);
  assert.match(approvalPolicyRunner, /ensureOrganization/);
  assert.match(approvalPolicyRunner, /organizationCard\.locator\("\.organization-active"\)/);
  assert.match(approvalPolicyRunner, /if \(!\(await activeBadge\.isVisible\(\)\.catch\(\(\) => false\)\)\)/);
  assert.match(approvalPolicyRunner, /for \(const engine of engines\)/);
  assert.match(approvalPolicyRunner, /cleanupSharedFixtures/);
  assert.match(approvalPolicyRunner, /await page\.waitForLoadState\("networkidle"\);\s+await page\.locator\("button\.auth-submit"\)\.waitFor/);
  assert.match(approvalPolicyRunner, /unchanged\.rows\[0\]/);
  assert.match(approvalPolicyRunner, /QA-007 cleanup failed/);
  assert.match(approvalPolicyRunner, /pageErrors/);
});


test("the cross-browser approval lifecycle smoke is wired into the disposable app harness", () => {
  assert.ok(workflow.includes('MULTI_BROWSER_APPROVAL_LIFECYCLE_E2E: "true"'));
  assert.ok(smokeRunner.includes("MULTI_BROWSER_APPROVAL_LIFECYCLE_E2E:-false"));
  assert.ok(smokeRunner.includes("playwright@1.65.2"));
  assert.ok(smokeRunner.includes("multi-browser-approval-lifecycle-smoke.mjs"));
  assert.ok(approvalLifecycleRunner.includes('expectedPlaywrightVersion = "1.65.2"'));
  assert.ok(approvalLifecycleRunner.includes('{ name: "Chromium", browserType: chromium }'));
  assert.ok(approvalLifecycleRunner.includes('{ name: "Firefox", browserType: firefox }'));
  assert.ok(approvalLifecycleRunner.includes('{ name: "WebKit", browserType: webkit }'));
  assert.ok(approvalLifecycleRunner.includes("/dashboard/approvals"));
  assert.ok(approvalLifecycleRunner.includes("nextExpiryDays = expiry === 30 ? 29 : expiry + 1"));
  assert.ok(approvalLifecycleRunner.includes("Approval policy saved\\."));
  assert.ok(approvalLifecycleRunner.includes("Change request submitted."));
  assert.ok(approvalLifecycleRunner.includes('assert.equal(cancelledRequest.status, "cancelled")'));
  assert.ok(approvalLifecycleRunner.includes('assert.equal(approvedRequest.status, "approved")'));
  assert.ok(approvalLifecycleRunner.includes("decision-recorded"));
  assert.ok(approvalLifecycleRunner.includes("approval_decision"));
  assert.ok(approvalLifecycleRunner.includes("readConfiguration(pool, fixture), false"));
  assert.ok(approvalLifecycleRunner.includes("readConfiguration(pool, fixture), true"));
  assert.ok(approvalLifecycleRunner.includes("pageErrors"));
  assert.ok(approvalLifecycleRunner.includes("QA-008 cleanup failed"));
  assert.ok(approvalLifecycleRunner.includes("approval decisions"));
  assert.ok(approvalLifecycleRunner.includes("approval_decision WHERE approval_request_id"));
  assert.ok(approvalLifecycleRunner.includes("primaryError"));
  assert.ok(approvalLifecycleRunner.includes("/approve/i"));
  assert.ok(approvalLifecycleRunner.includes("fixture.flagId.slice(0, 8)"));
  assert.ok(approvalLifecycleRunner.includes("for (const engine of engines)"));
});
