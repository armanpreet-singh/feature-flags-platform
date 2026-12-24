import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { classifyRscStreamFailure } from "../apps/web/tooling/multi-browser-rsc-stream-diagnostics.mjs";

// These are deliberately structural CI contracts for workflow wiring and smoke
// scenario ordering. Runtime behavior is exercised by the browser smoke jobs;
// update these guards alongside intentional smoke-runner refactors.

const [workflow, smokeRunner, browserRunner, approvalDashboardRunner, approvalPolicyRunner, approvalLifecycleRunner, projectFlagLifecycleRunner, approvalDelegationRunner, approvalQuorumRunner, dashboardForms, approvalTestHelpers, operationsDashboardPage, authForm, operationsOperatorRunner, operationsOperatorFixture, operationsOperatorSetup, operationsMetricsRunner, emailVerificationFixture, invitationResendRunner, organizationManager, pendingInvitationIndex, organizationSmokeHelpers] = await Promise.all([
  readFile(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8"),
  readFile(new URL("./smoke-apps.sh", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/multi-browser-auth-smoke.mjs", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/approval-dashboard.browser-e2e.mjs", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/multi-browser-approval-policy-smoke.mjs", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/multi-browser-approval-lifecycle-smoke.mjs", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/multi-browser-project-flag-lifecycle-smoke.mjs", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/multi-browser-approval-delegation-lifecycle-smoke.mjs", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/multi-browser-approval-quorum-smoke.mjs", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/components/dashboard-forms.tsx", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/approval-test-helpers.mjs", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/app/operations/page.tsx", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/components/auth-form.tsx", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/multi-browser-operations-operator-smoke.mjs", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/operations-operator-fixture.mjs", import.meta.url), "utf8"),
  readFile(new URL("./operations-operator-smoke-setup.sh", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/multi-browser-operations-metrics-smoke.mjs", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/email-verification-fixture.mjs", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/multi-browser-invitation-resend-smoke.mjs", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/components/organization-manager.tsx", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/pending-invitation-admin-index.mjs", import.meta.url), "utf8"),
  readFile(new URL("../apps/web/tooling/multi-browser-organization-smoke-helpers.mjs", import.meta.url), "utf8"),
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

test("authenticated browser smoke enables the integrated Next.js development server", () => {
  const serverSelection = smokeRunner.indexOf('if [[ "${APPROVAL_BROWSER_E2E:-false}" == "true" ]]');
  const devStart = smokeRunner.indexOf("node tooling/start-web.mjs dev", serverSelection);
  const productionStart = smokeRunner.indexOf("node tooling/start-web.mjs start", serverSelection);
  assert.ok(serverSelection >= 0 && devStart > serverSelection && productionStart > devStart);
  const normalizedSmokeRunner = smokeRunner.replaceAll(String.fromCharCode(92) + "\n", " ");
  assert.match(normalizedSmokeRunner, /PORT="\$WEB_PORT"\s+exec node tooling\/start-web\.mjs dev/);
  assert.match(normalizedSmokeRunner, /PORT="\$WEB_PORT" exec node tooling\/start-web\.mjs start/);
  const elseIndex = smokeRunner.indexOf("\nelse\n", serverSelection);
  assert.ok(elseIndex >= 0 && elseIndex < productionStart,
    "the auth integration and browser journeys must share the same hydrated app server mode");
});

test("the Chromium approval smoke dispatches browser mouse input for the controlled delegation checkbox", () => {
  assert.match(approvalDashboardRunner, /element\.scrollIntoView\(\{ block: 'center', inline: 'center' \}\)/);
  assert.match(approvalDashboardRunner, /Input\.dispatchMouseEvent/);
  assert.match(approvalDashboardRunner, /await clickCheckbox\('input\[aria-label="Allow approval delegation"\]'\)/);
});

test("the cross-browser journey checks the protected route and authenticated profile", () => {
  assert.match(browserRunner, /expectedPlaywrightVersion = "1\.65\.2"/);
  assert.match(browserRunner, /\{ name: "Chromium", browserType: chromium \}/);
  assert.match(browserRunner, /\{ name: "Firefox", browserType: firefox \}/);
  assert.match(browserRunner, /\{ name: "WebKit", browserType: webkit \}/);
  assert.match(browserRunner, /dashboard\/approvals/);
  assert.match(browserRunner, /confirmPassword/);
  assert.match(browserRunner, /url\.pathname === "\/profile"/);
  assert.match(authForm, /data-hydrated=\{hydrated \? "true" : "false"\}/);
  assert.match(authForm, /useEffect\(\(\) => \{\s+setHydrated\(true\)/);
  assert.ok(browserRunner.includes('form.auth-form[data-hydrated="true"]'));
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
  const policySignInStart = approvalPolicyRunner.indexOf("async function signIn(page, email) {");
  const policySignInEnd = approvalPolicyRunner.indexOf("async function activateOrganization(", policySignInStart);
  const policySignIn = approvalPolicyRunner.slice(policySignInStart, policySignInEnd);
  assert.ok(policySignInStart >= 0 && policySignInEnd > policySignInStart);
  assert.ok(policySignIn.includes("page.waitForFunction((address) =>"));
  assert.ok(policySignIn.includes('window.location.pathname === "/profile" && body.includes(address)'));
  assert.ok(policySignIn.includes('form.auth-form[data-hydrated="true"]'),
    "the approval-policy smoke must wait for the React auth form to hydrate before submitting");
  assert.ok(policySignIn.includes("async function fillAndSubmit()"));
  assert.ok(policySignIn.includes("if (!submitState && new URL(page.url()).pathname === \"/sign-in\")"),
    "the approval-policy smoke may retry once when the initial click precedes client hydration");
  assert.ok(policySignIn.includes("Sign-in form submit handler did not activate"));
  assert.ok(policySignIn.includes('const profileUrl = new URL("/profile", baseUrl).toString()'));
  assert.ok(policySignIn.includes('await page.goto(profileUrl, { waitUntil: "domcontentloaded" })'));
  assert.ok(policySignIn.includes("Sign-in did not reach the authenticated profile"));
  assert.ok(!policySignIn.includes('await page.waitForURL((url) => url.pathname === "/profile"'),
    "the approval-policy smoke must not depend solely on a client-side profile navigation event");
  assert.ok(!policySignIn.includes('waitForLoadState("networkidle", { timeout: 5_000 }).catch'),
    "the approval-policy smoke must not swallow navigation-wait failures");
  assert.match(approvalPolicyRunner, /api\/auth\/token/);
  assert.match(approvalPolicyRunner, /approval-requests\/policy/);
  assert.match(approvalPolicyRunner, /writeResponse\.status, 403/);
  assert.match(approvalPolicyRunner, /expectedPolicy/);
  const policySubmit = approvalPolicyRunner.indexOf('await page.locator(".dashboard-approval-policy-form button[type=');
  const policyConfirmation = approvalPolicyRunner.indexOf("await page.getByText(/Approval policy saved");
  const persistedPolicyCheck = approvalPolicyRunner.indexOf("await waitForOwnerPolicy(pool, expectedPolicy);");
  assert.ok(policySubmit >= 0 && policyConfirmation > policySubmit && persistedPolicyCheck > policyConfirmation,
    "the policy smoke must await its completed server-action confirmation before leaving the page or checking persistence");
  assert.match(approvalPolicyRunner, /if \(accountsRegistered\) return/);
  assert.match(approvalPolicyRunner, /ensureOrganization/);
  const policyOrganizationStart = approvalPolicyRunner.indexOf("async function ensureOrganization(pool, page) {");
  const policyOrganizationEnd = approvalPolicyRunner.indexOf("async function runEngine(", policyOrganizationStart);
  const policyOrganization = approvalPolicyRunner.slice(policyOrganizationStart, policyOrganizationEnd);
  assert.ok(policyOrganizationStart >= 0 && policyOrganizationEnd > policyOrganizationStart);
  assert.match(policyOrganization, /page\.waitForFunction\(\s*async \(expectedName\) =>/);
  assert.match(policyOrganization, /organizations\.find\(\(item\) => item\?\.name === expectedName\)/);
  assert.match(policyOrganization, /typeof organization\?\.id !== "string" \|\| organization\.id\.trim\(\)\.length === 0/);
  assert.match(policyOrganization, /return \{ id: organization\.id, name: organization\.name \}/);
  assert.match(policyOrganization, /persistedOrganization\.name, organizationName/);
  assert.match(policyOrganization, /organizationId\.trim\(\)\.length > 0/);
  assert.match(policyOrganization, /polling: 250/);
  assert.match(policyOrganization, /persistedOrganizationHandle\.jsonValue\(\)/);
  assert.ok(!policyOrganization.includes("page.evaluate"),
    "the persisted organization ID must come from the retrying API wait, not a separate one-shot fetch");
  assert.match(approvalPolicyRunner, /organizationCard\.locator\("\.organization-active"\)/);
  assert.match(approvalPolicyRunner, /if \(!\(await activeBadge\.isVisible\(\)\.catch\(\(\) => false\)\)\)/);
  assert.match(approvalPolicyRunner, /for \(const engine of engines\)/);
  assert.match(approvalPolicyRunner, /cleanupSharedFixtures/);
  assert.match(approvalPolicyRunner, /await page\.waitForLoadState\("networkidle"\);\s+await page\.locator\("button\.auth-submit"\)\.waitFor/);
  assert.match(approvalPolicyRunner, /unchanged\.rows\[0\]/);
  assert.match(approvalPolicyRunner, /QA-007 cleanup failed/);
  assert.match(approvalPolicyRunner, /pageErrors/);
  const policyNavigation = approvalPolicyRunner.indexOf('await page.goto(new URL("/dashboard/approvals", baseUrl)');
  const policyHydration = approvalPolicyRunner.indexOf('await page.waitForLoadState("networkidle");', policyNavigation);
  const delegationToggle = approvalPolicyRunner.indexOf('await page.locator(\'input[aria-label="Allow approval delegation"]\').check();');
  assert.ok(
    policyNavigation >= 0 && policyHydration > policyNavigation && delegationToggle > policyHydration,
    "the controlled approval policy checkbox must not be used before the dashboard client has hydrated",
  );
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
  const signInStart = approvalLifecycleRunner.indexOf("async function signIn(page, email) {");
  const signInEnd = approvalLifecycleRunner.indexOf("async function signOut(page, email)", signInStart);
  const signInHelper = approvalLifecycleRunner.slice(signInStart, signInEnd);
  assert.ok(signInStart >= 0 && signInEnd > signInStart);
  assert.ok(signInHelper.includes("page.waitForFunction((address) =>"));
  const signInHydration = signInHelper.indexOf('form.auth-form[data-hydrated="true"]');
  const signInSubmit = signInHelper.indexOf('await page.locator(\'form button[type="submit"]\').click()');
  assert.ok(signInHydration >= 0 && signInSubmit > signInHydration,
    "the lifecycle smoke must wait for React auth-form hydration before submitting credentials");
  assert.ok(signInHelper.includes('window.location.pathname === "/profile" && body.includes(address)'));
  assert.ok(signInHelper.includes('const profileUrl = new URL("/profile", baseUrl).toString()'));
  assert.ok(signInHelper.includes('await page.goto(profileUrl, { waitUntil: "domcontentloaded" })'));
  assert.ok(signInHelper.includes("Sign-in did not reach the authenticated profile"));
  assert.ok(!signInHelper.includes('await page.waitForURL((url) => url.pathname === "/profile"'),
    "the WebKit smoke must not depend solely on a client-side profile navigation event");
  assert.ok(approvalLifecycleRunner.includes("/dashboard/approvals"));
  assert.ok(approvalLifecycleRunner.includes("nextExpiryDays = expiry === 30 ? 29 : expiry + 1"));
  assert.ok(approvalLifecycleRunner.includes("waitForPolicyFormHydration"));
  assert.ok(approvalLifecycleRunner.includes("waitForPolicyFormValues"));
  assert.ok(approvalLifecycleRunner.includes("waitForPolicySaveResult"));
  assert.ok(approvalTestHelpers.includes("Approval policy saved. New requests require "));
  assert.ok(approvalLifecycleRunner.includes("hasText: /^Change request submitted\\./"));
  assert.ok(approvalLifecycleRunner.includes('assert.equal(cancelledRequest.status, "cancelled")'));
  assert.ok(approvalLifecycleRunner.includes('assert.equal(approvedRequest.status, "approved")'));
  assert.ok(approvalLifecycleRunner.includes('assert.equal(rejectionRequest.requested_state.enabled, false)'));
  assert.ok(approvalLifecycleRunner.includes('assert.equal(rejectedRequest.status, "rejected")'));
  assert.ok(approvalLifecycleRunner.includes('assert.equal(rejectedRequest.decided_by, adminId'));
  assert.ok(approvalLifecycleRunner.includes('assert.equal(rejectionDecision.rows[0].decision, "rejected")'));
  assert.ok(approvalLifecycleRunner.includes('action = \'approval.rejected\''));
  assert.ok(approvalLifecycleRunner.includes('rejectionAudit.rows[0].actor_id, adminId'));
  assert.ok(approvalLifecycleRunner.includes('status=rejected'));
  assert.ok(approvalLifecycleRunner.includes('getByRole("button", { name: "Approve", exact: true }).count(), 0'));
  assert.ok(approvalLifecycleRunner.includes('getByRole("button", { name: "Reject", exact: true }).count(), 0'));
  assert.ok(approvalLifecycleRunner.includes('getByRole("button", { name: "Cancel request", exact: true }).count(), 0'));
  assert.ok(approvalLifecycleRunner.includes("async function signOut(page, email)"));
  assert.ok(approvalLifecycleRunner.includes("await signOut(page, ownerEmail);"));
  assert.ok(approvalLifecycleRunner.includes("await signOut(page, adminEmail);"));
  assert.ok(organizationManager.includes('from "@/lib/organization-selection-state.mjs"'),
    "the organization manager must wire the tested selection state reducer");
  assert.ok(organizationManager.includes("organizationSelectionReducer"));
  assert.ok(organizationManager.includes("dispatchOrganizationSelection"));
  assert.match(organizationSmokeHelpers, /page\.waitForResponse\(/);
  assert.match(organizationSmokeHelpers, /url\.searchParams\.has\("_rsc"\)/);
  assert.match(organizationSmokeHelpers, /request\.resourceType\(\) === "document"/);
  assert.match(organizationSmokeHelpers, /waitForFunction\([\s\S]*?polling: 250/);
  assert.match(organizationSmokeHelpers, /api\/auth\/get-session/);
  assert.match(approvalLifecycleRunner, /waitForActiveOrganizationSession\(page, organizationId\)/);
  assert.match(approvalPolicyRunner, /waitForActiveOrganizationSession\(page, organizationId\)/);
  const lifecycleActivationStart = approvalLifecycleRunner.indexOf("async function activateOrganization");
  const lifecycleActivationEnd = approvalLifecycleRunner.indexOf("\nasync function ensureAccounts", lifecycleActivationStart);
  const lifecycleActivation = approvalLifecycleRunner.slice(lifecycleActivationStart, lifecycleActivationEnd);
  assert.ok(lifecycleActivationStart >= 0 && lifecycleActivationEnd > lifecycleActivationStart);
  assert.ok(lifecycleActivation.includes("waitForOrganizationRouteRefresh(page, baseUrl)"));
  assert.ok(!lifecycleActivation.includes('waitForLoadState("networkidle")'));
  const policyActivationStart = approvalPolicyRunner.indexOf("async function activateOrganization");
  const policyActivationEnd = approvalPolicyRunner.indexOf("\nasync function waitForOwnerPolicy", policyActivationStart);
  const policyActivation = approvalPolicyRunner.slice(policyActivationStart, policyActivationEnd);
  assert.ok(policyActivationStart >= 0 && policyActivationEnd > policyActivationStart);
  assert.ok(policyActivation.includes("waitForOrganizationRouteRefresh(page, baseUrl)"));
  assert.ok(!policyActivation.includes('waitForLoadState("networkidle")'));
  assert.ok(approvalLifecycleRunner.includes("page.getByRole(\"button\", {"));
  assert.ok(approvalLifecycleRunner.includes("assert.equal(rejectionRequest.decided_by, null)"));
  assert.ok(approvalLifecycleRunner.includes("assert.equal(rejectionRequest.decided_at, null)"));
  assert.ok(approvalLifecycleRunner.includes("rejectedRequest.decided_at instanceof Date"));
  assert.ok(approvalLifecycleRunner.includes("rejection must leave the previously approved configuration enabled"));
  assert.ok(approvalLifecycleRunner.includes('status") === "all"'));
  assert.ok(approvalLifecycleRunner.includes('name: "Rejected", exact: true'));
  assert.ok(approvalLifecycleRunner.includes('"/dashboard/approvals?status=rejected"'));
  const rejectionSubmit = approvalLifecycleRunner.indexOf("const disableRequestButton =");
  const rejectionPendingPersisted = approvalLifecycleRunner.indexOf("const rejectionRequest = await readLatestRequest(pool, fixture)");
  const rejectionAdminSignIn = approvalLifecycleRunner.indexOf("await signIn(page, adminEmail);", rejectionPendingPersisted);
  const rejectionAction = approvalLifecycleRunner.indexOf("await rejectButton.click()");
  assert.ok(approvalLifecycleRunner.includes('has: page.getByText("Pending", { exact: true })'));
  assert.ok(approvalLifecycleRunner.includes('await rejectedFilterLink.getAttribute("href")'));
  const rejectedFilter = approvalLifecycleRunner.indexOf('"/dashboard/approvals?status=rejected"');
  const rejectedStatePersisted = approvalLifecycleRunner.indexOf('assert.equal(rejectedRequest.status, "rejected")');
  const rejectionDecisionPersisted = approvalLifecycleRunner.indexOf('assert.equal(rejectionDecision.rows[0].decision, "rejected")');
  const rejectionAuditPersisted = approvalLifecycleRunner.indexOf("action = \'approval.rejected\'");
  const rejectedConfigurationCheck = approvalLifecycleRunner.indexOf("rejection must leave the previously approved configuration enabled");
  assert.ok(
    rejectionSubmit >= 0 && rejectionPendingPersisted > rejectionSubmit &&
      rejectionAdminSignIn > rejectionPendingPersisted && rejectionAction > rejectionAdminSignIn &&
      rejectedFilter > rejectionAction && rejectedStatePersisted > rejectedFilter &&
      rejectionDecisionPersisted > rejectedStatePersisted && rejectionAuditPersisted > rejectionDecisionPersisted &&
      rejectedConfigurationCheck > rejectionAuditPersisted,
    "the browser lifecycle must verify owner submission, independent admin rejection, terminal history, decision/audit attribution and unchanged configuration in order",
  );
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


test("the cross-browser approval quorum smoke is wired into the disposable app harness", () => {
  assert.ok(workflow.includes('MULTI_BROWSER_APPROVAL_QUORUM_E2E: "true"'));
  assert.ok(smokeRunner.includes("MULTI_BROWSER_APPROVAL_QUORUM_E2E:-false"));
  assert.ok(smokeRunner.includes("multi-browser-approval-quorum-smoke.mjs"));
  assert.ok(approvalQuorumRunner.includes('expectedPlaywrightVersion = "1.65.2"'));
  assert.ok(approvalQuorumRunner.includes('{ name: "Chromium", browserType: chromium }'));
  assert.ok(approvalQuorumRunner.includes('{ name: "Firefox", browserType: firefox }'));
  assert.ok(approvalQuorumRunner.includes('{ name: "WebKit", browserType: webkit }'));
  assert.ok(approvalQuorumRunner.includes('INSERT INTO auth.member'));
  assert.ok(approvalQuorumRunner.includes("Cross-browser Quorum Admin One"));
  assert.ok(approvalQuorumRunner.includes("Cross-browser Quorum Admin Two"));
  assert.ok(approvalQuorumRunner.includes("async function register({"));
  assert.ok(approvalQuorumRunner.includes("async function waitForPendingRegistration()"));
  assert.ok(approvalQuorumRunner.includes('if (submissionState === "pending")'));
  assert.ok(approvalQuorumRunner.includes("pendingSubmissionTimedOut = submissionState === null"));
  assert.ok(approvalQuorumRunner.includes("refusing to retry an unresolved submission"));
  assert.ok(approvalQuorumRunner.includes("await register({ ...context, displayName:"));
  assert.ok(approvalQuorumRunner.includes('SELECT "id" FROM auth."user" WHERE "email" = $1 LIMIT 1'));
  assert.ok(approvalQuorumRunner.includes('new URL("/sign-in?registered=1", baseUrl)'));
  assert.ok(approvalQuorumRunner.includes("await page.getByRole(\"status\").filter({"));
  assert.match(
    approvalQuorumRunner,
    /retry once from a fresh document only after confirming no account\s*\/\/\s*was persisted/i,
  );
  assert.ok(approvalQuorumRunner.includes("JSON.stringify(authRequestFailures)"));
  assert.ok(approvalQuorumRunner.includes("await saveQuorumPolicy(pool, page, 2)"));
  assert.ok(approvalQuorumRunner.includes("await saveQuorumPolicy(pool, page, 1)"));
  assert.ok(approvalQuorumRunner.includes("assert.equal(submitted.required_approvals, 2)"));
  assert.ok(approvalQuorumRunner.includes("0 of 2 required approvals"));
  assert.ok(approvalQuorumRunner.includes("1 of 2 required approvals"));
  assert.ok(approvalQuorumRunner.includes("2 of 2 required approvals"));
  assert.ok(approvalQuorumRunner.includes("existing request must retain its original two-vote quorum"));
  assert.ok(approvalQuorumRunner.includes("existing voter snapshot must remain unchanged"));
  assert.ok(approvalQuorumRunner.includes("assert.equal(afterFirstVote.status, \"pending\")"));
  assert.ok(approvalQuorumRunner.includes("assert.equal(completed.status, \"approved\")"));
  assert.ok(approvalQuorumRunner.includes("new Set([firstAdminId, secondAdminId])"));
  assert.ok(approvalQuorumRunner.includes("approval.vote_recorded"));
  assert.ok(approvalQuorumRunner.includes("approval.approved"));
  assert.ok(approvalQuorumRunner.includes("configuration must change only after the second distinct admin vote"));
  const expiryScenarioStart = approvalQuorumRunner.indexOf("// QA-014: let the actual API scheduler expire a due request after its first vote.");
  assert.ok(expiryScenarioStart > 0, "the QA-014 expiry scenario must be present after the original quorum lifecycle");
  const quorumLifecycle = approvalQuorumRunner.slice(0, expiryScenarioStart);
  const submitted = quorumLifecycle.indexOf("const submitted = await readRequest(pool, fixture)");
  const firstVoteAction = quorumLifecycle.indexOf('getByRole("button", { name: "Approve", exact: true }).click()');
  const firstVotePersisted = quorumLifecycle.indexOf("const afterFirstVote = await readRequest(pool, fixture)");
  const policyReduced = quorumLifecycle.indexOf("await saveQuorumPolicy(pool, page, 1)");
  const secondVoteAction = quorumLifecycle.lastIndexOf('getByRole("button", { name: "Approve", exact: true }).click()');
  const quorumCompleted = quorumLifecycle.indexOf("const completed = await readRequest(pool, fixture)");
  const appliedConfiguration = quorumLifecycle.indexOf("configuration must change only after the second distinct admin vote");
  assert.ok(
    submitted >= 0 && firstVoteAction > submitted && firstVotePersisted > firstVoteAction &&
      policyReduced > firstVotePersisted && secondVoteAction > policyReduced &&
      quorumCompleted > secondVoteAction && appliedConfiguration > quorumCompleted,
    "the browser journey must show one vote pending, preserve the captured quorum through a policy reduction, then apply only after the second distinct admin vote",
  );
  assert.ok(approvalQuorumRunner.includes("pageErrors"));
  assert.ok(approvalQuorumRunner.includes("QA-013 cleanup failed"));
});

test("cross-browser approval request expiry preserves history and hides terminal actions", () => {
  assert.ok(approvalQuorumRunner.includes("const expiryFixture = await seedFixture(pool, name.toLowerCase() + \"-expiry\")"));
  assert.ok(approvalQuorumRunner.includes("async function waitForCondition({ read, isSatisfied, timeoutMs, pollIntervalMs, timeoutMessage })"));
  assert.ok(approvalQuorumRunner.includes("latestReadError = error"));
  assert.ok(approvalQuorumRunner.includes("timeoutError.cause = latestReadError"));
  assert.ok(approvalQuorumRunner.includes("async function waitForRequestPastCreationGrace(pool, requestId, timeoutMs = 30_000)"));
  assert.ok(approvalQuorumRunner.includes("async function waitForRequestStatus(pool, fixture, expectedStatus, timeoutMs = 120_000)"));
  assert.ok(approvalQuorumRunner.includes("created_at + INTERVAL '5 seconds'"));
  assert.ok(approvalQuorumRunner.includes("SELECT expires_at > clock_timestamp() AS is_future FROM public.approval_request"));
  assert.ok(!approvalQuorumRunner.includes("expirySubmitted.expires_at.getTime() > Date.now()"));
  assert.ok(approvalQuorumRunner.includes("PostgreSQL clock_timestamp() uses the wall clock rather than transaction-start time."));
  assert.ok(approvalQuorumRunner.includes("Test-only: accelerate this disposable CI request's deadline"));
  assert.ok(approvalQuorumRunner.includes('await waitForRequestStatus(pool, expiryFixture, "expired")'));
  assert.ok(approvalQuorumRunner.includes('new URL("/dashboard/approvals?status=expired", baseUrl)'));
  assert.ok(approvalQuorumRunner.includes("This request expired before a decision"));
  assert.ok(approvalQuorumRunner.includes("action = 'approval.expired'"));
  assert.ok(approvalQuorumRunner.includes('"approval-expiry-sweeper"'));
  assert.ok(approvalQuorumRunner.includes("expiry must preserve the original two-admin voter snapshot"));
  assert.ok(approvalQuorumRunner.includes("expiry must retain the first admin vote"));
  assert.ok(approvalQuorumRunner.includes("request expiry must never apply the proposed disable"));
  const submitted = approvalQuorumRunner.indexOf("const expirySubmitted = await readRequest(pool, expiryFixture)");
  const firstVote = approvalQuorumRunner.indexOf("readDecisions(pool, expirySubmitted.id)");
  const graceElapsed = approvalQuorumRunner.indexOf("await waitForRequestPastCreationGrace(pool, expirySubmitted.id)");
  const forceExpiry = approvalQuorumRunner.indexOf("UPDATE public.approval_request SET expires_at = created_at + INTERVAL '5 seconds'");
  const expiredState = approvalQuorumRunner.indexOf('await waitForRequestStatus(pool, expiryFixture, "expired")');
  const expiredFilter = approvalQuorumRunner.indexOf('new URL("/dashboard/approvals?status=expired", baseUrl)');
  const expiryAudit = approvalQuorumRunner.indexOf("action = 'approval.expired'");
  // Intentional lifecycle-order guard: update this contract alongside runner refactors.
  // The runner is an executable browser smoke, so this permanent contract pins the
  // key state transitions without importing and launching browser engines in node:test.
  assert.ok(
    submitted >= 0 && firstVote > submitted && graceElapsed > firstVote && forceExpiry > graceElapsed &&
      expiredState > forceExpiry && expiredFilter > expiredState && expiryAudit > expiredFilter,
    "the browser journey must record one vote, age the disposable request, wait for the real expiry sweeper, and inspect expired history/audit attribution",
  );
});

test("cross-browser delegated approval phase markers retain the lifecycle order", () => {
  // The browser smoke itself provides behavioral coverage; these stable phase markers
  // guard only the intended ordering, not selectors, local variable names or SQL formatting.
  const markers = [
    "// QA-015 phase 1: create a request before the grant is accepted.",
    "// QA-015 phase 2: inspect the delegate inbox before accepting the pending grant.",
    "// QA-015 phase 3: create the delegated-vote request only after the grant is active.",
    "// QA-015 phase 3a: the accepted delegate records the first approval vote.",
    "// QA-015 phase 3b: the grantor supplies the second, distinct quorum vote.",
    "// QA-015 phase 4: restore opt-in so the per-engine fixture is ready for later scenarios.",
  ];
  const positions = markers.map((marker) => approvalQuorumRunner.indexOf(marker));
  assert.ok(positions.every((position) => position >= 0), "all QA-015 lifecycle phase markers must be present");
  assert.ok(
    positions.every((position, index) => index === 0 || position > positions[index - 1]),
    "QA-015 must keep pre-acceptance checks, grant acceptance, delegated first vote, grantor second vote and policy reset in order",
  );
  const scenarioStart = positions[0];
  const scenarioEnd = approvalQuorumRunner.indexOf("\n    assert.deepEqual(pageErrors", scenarioStart);
  assert.ok(scenarioEnd > positions[positions.length - 1],
    "the QA-015 scenario boundary must include all lifecycle phases and end before generic browser cleanup assertions");
});

test("the cross-browser project and flag lifecycle smoke is wired into the disposable app harness", () => {
  assert.match(workflow, /MULTI_BROWSER_PROJECT_FLAG_E2E: "true"/);
  assert.match(smokeRunner, /MULTI_BROWSER_PROJECT_FLAG_E2E:-false/);
  assert.match(smokeRunner, /playwright@1\.65\.2/);
  assert.match(smokeRunner, /multi-browser-project-flag-lifecycle-smoke\.mjs/);
  assert.match(projectFlagLifecycleRunner, /expectedPlaywrightVersion = "1\.65\.2"/);
  assert.match(projectFlagLifecycleRunner, /\{ name: "Chromium", browserType: chromium \}/);
  assert.match(projectFlagLifecycleRunner, /\{ name: "Firefox", browserType: firefox \}/);
  assert.match(projectFlagLifecycleRunner, /\{ name: "WebKit", browserType: webkit \}/);
  const signInRunnerStart = projectFlagLifecycleRunner.indexOf("async function signIn(page, name, diagnostics) {");
  const signInRunnerEnd = projectFlagLifecycleRunner.indexOf("async function ensureOwner(", signInRunnerStart);
  const signInRunner = projectFlagLifecycleRunner.slice(signInRunnerStart, signInRunnerEnd);
  const signInNetworkIdle = signInRunner.indexOf('await page.waitForLoadState("networkidle");');
  const signInHydrationDelay = signInRunner.indexOf("await page.waitForTimeout(500);", signInNetworkIdle);
  assert.ok(signInRunnerStart >= 0 && signInRunnerEnd > signInRunnerStart && signInNetworkIdle >= 0 && signInHydrationDelay > signInNetworkIdle, "WebKit project/flag sign-in must allow hydration to settle after network idle");
  assert.match(projectFlagLifecycleRunner, /document\.body\?\.textContent/);
  assert.match(projectFlagLifecycleRunner, /organization-create form/);
  assert.match(projectFlagLifecycleRunner, /dashboard-layout aside \.dashboard-create form/);
  assert.match(projectFlagLifecycleRunner, /flag-create-title/);
  assert.match(projectFlagLifecycleRunner, /dashboard-flag-edit/);
  assert.match(projectFlagLifecycleRunner, /dashboard-archive-confirmation/);
  assert.match(projectFlagLifecycleRunner, /Feature flag created\./);
  assert.match(projectFlagLifecycleRunner, /Feature flag details updated\./);
  assert.match(projectFlagLifecycleRunner, /page\.waitForFunction\([\s\S]*?document\.querySelector\("\.dashboard-flag-edit \[role=status\]"\)/);
  assert.match(projectFlagLifecycleRunner, /flag-archived/);
  assert.match(projectFlagLifecycleRunner, /A feature flag with this key already exists in the project\./);
  assert.match(projectFlagLifecycleRunner, /public\.project WHERE id = \$1 AND organization_id = \$2/);
  assert.match(projectFlagLifecycleRunner, /public\.feature_flag WHERE project_id = \$1 AND key = \$2/);
  assert.match(projectFlagLifecycleRunner, /SELECT name, description, archived_at FROM public\.feature_flag/);
  assert.match(projectFlagLifecycleRunner, /archived_at instanceof Date/);
  assert.match(projectFlagLifecycleRunner, /COUNT\(\*\)::int AS count FROM public\.feature_flag/);
  assert.match(projectFlagLifecycleRunner, /pageErrors/);
  assert.match(projectFlagLifecycleRunner, /QA-009 cleanup failed/);
  assert.match(projectFlagLifecycleRunner, /for \(const engine of engines\)/);
  const projectCreate = projectFlagLifecycleRunner.indexOf("projectForm.locator('button[type=");
  const projectPersist = projectFlagLifecycleRunner.indexOf("const createdProject = await pool.query");
  const flagCreate = projectFlagLifecycleRunner.indexOf("Feature flag created.");
  const flagUpdate = projectFlagLifecycleRunner.indexOf("Feature flag details updated.");
  const flagArchive = projectFlagLifecycleRunner.indexOf("const archivedFlag = await pool.query");
  const keyReuse = projectFlagLifecycleRunner.indexOf("A feature flag with this key already exists in the project.");
  assert.ok(
    projectCreate >= 0 && projectPersist > projectCreate && flagCreate > projectPersist &&
      flagUpdate > flagCreate && flagArchive > flagUpdate && keyReuse > flagArchive,
    "the browser smoke must create and verify a project, then create/edit/archive a flag and verify archived-key reservation",
  );
});


test("the cross-browser approval delegation lifecycle smoke is wired into the disposable app harness", () => {
  assert.match(workflow, /MULTI_BROWSER_APPROVAL_DELEGATION_E2E: "true"/);
  assert.match(smokeRunner, /MULTI_BROWSER_APPROVAL_DELEGATION_E2E:-false/);
  assert.match(smokeRunner, /playwright@1\.65\.2/);
  assert.match(smokeRunner, /multi-browser-approval-delegation-lifecycle-smoke\.mjs/);
  assert.match(approvalDelegationRunner, /expectedPlaywrightVersion = "1\.65\.2"/);
  assert.match(approvalDelegationRunner, /\{ name: "Chromium", browserType: chromium \}/);
  assert.match(approvalDelegationRunner, /\{ name: "Firefox", browserType: firefox \}/);
  assert.match(approvalDelegationRunner, /\{ name: "WebKit", browserType: webkit \}/);
  assert.match(approvalDelegationRunner, /approvalDelegationEnabled/);
  assert.match(approvalDelegationRunner, /dashboard-approval-delegations/);
  assert.match(approvalDelegationRunner, /delegateEmail/);
  assert.match(approvalDelegationRunner, /Delegation request sent\./);
  assert.match(approvalDelegationRunner, /Incoming delegation/);
  assert.match(approvalDelegationRunner, /Outgoing delegation/);
  assert.match(approvalDelegationRunner, /Confirm revocation/);
  assert.match(approvalDelegationRunner, /public\.approval_delegation/);
  assert.match(approvalDelegationRunner, /approval\.delegation\.created/);
  assert.match(approvalDelegationRunner, /approval\.delegation\.accepted/);
  assert.match(approvalDelegationRunner, /approval\.delegation\.revoked/);
  assert.match(approvalDelegationRunner, /approval\.delegation\.declined/);
  assert.match(approvalDelegationRunner, /approval\.delegation\.expired/);
  assert.match(approvalDelegationRunner, /declined_at/);
  assert.match(approvalDelegationRunner, /expired_at/);
  assert.match(approvalDelegationRunner, /approval-delegation-expiry/);
  assert.match(approvalDelegationRunner, /function createPendingDelegation\(page, pool\)/);
  assert.match(approvalDelegationRunner, /INTERVAL '1 millisecond'/);
  assert.match(approvalDelegationRunner, /findDelegationCard\(page, "Incoming delegation", "Declined"\)/);
  assert.match(approvalDelegationRunner, /findDelegationCard\(page, "Incoming delegation", "Expired"\)/);
  assert.match(approvalDelegationRunner, /owner replacement delegation card missing/);
  assert.match(approvalDelegationRunner, /SELECT status, duration_days, \(expires_at > NOW\(\)\) AS deadline_future/);
  assert.match(approvalDelegationRunner, /dashboardText/);
  assert.match(approvalDelegationRunner, /revoked_by/);
  assert.match(approvalDelegationRunner, /QA-011 cleanup failed/);
  assert.match(approvalDelegationRunner, /function configureEngineFixture\(\)/);
  assert.ok(approvalDelegationRunner.includes("async function ensureOrganization(pool) {"));
  assert.ok(approvalDelegationRunner.includes('INSERT INTO auth.organization ("id", "name", "slug", "createdAt")'));
  assert.ok(approvalDelegationRunner.includes('INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt")'));
  assert.ok(approvalDelegationRunner.includes("await ensureOrganization(pool);"));
  assert.ok(approvalDelegationRunner.includes("Organization and membership setup is fixture provisioning"));
  assert.ok(approvalDelegationRunner.includes("ownerEmail = `qa-delegation-owner-${suffix}@example.test`"));
  assert.ok(approvalDelegationRunner.includes("adminEmail = `qa-delegation-admin-${suffix}@example.test`"));
  assert.ok(approvalDelegationRunner.includes("organizationSlug = `approval-delegation-${suffix.slice(0, 12)}`"));
  assert.match(approvalDelegationRunner, /configureEngineFixture\(\);[\s\S]*?await runEngine\(engine\.name, engine\.browserType\);[\s\S]*?await cleanupSharedFixtures\(\)/);
  assert.match(approvalDelegationRunner, /pageErrors/);
  assert.match(approvalDelegationRunner, /setTimeout\(resolve, 250\)/, "delegation status polling must be rate-limited");
  assert.match(approvalDelegationRunner, /throw new Error\("Approval delegation did not transition to " \+ expectedStatus\)/, "delegation status polling must fail explicitly at its deadline");
  assert.match(approvalDelegationRunner, /expired\.expires_at instanceof Date/, "lazy expiry must assert the persisted non-null deadline before comparing it");
  assert.match(approvalDelegationRunner, /if \(delegationId !== null\)[\s\S]*?assert\.equal\(typeof delegationId, "string"/, "specific delegation IDs must be validated before the UUID cast");
  assert.match(approvalDelegationRunner, /assert\.match\(\s*delegationId,[\s\S]*?UUID from the disposable test fixture/, "specific delegation IDs must match the UUID shape");
  const delegationReaderStart = approvalDelegationRunner.indexOf("async function readLatestDelegation(");
  const delegationReaderEnd = approvalDelegationRunner.indexOf("async function waitForDelegationStatus(", delegationReaderStart);
  const delegationReader = approvalDelegationRunner.slice(delegationReaderStart, delegationReaderEnd);
  assert.ok(delegationReaderStart >= 0 && delegationReaderEnd > delegationReaderStart);
  assert.equal((delegationReader.match(/\bSELECT\b/g) ?? []).length, 1, "delegation reader must issue exactly one SELECT statement");
  assert.match(approvalDelegationRunner, /async function readLatestDelegation\(pool, delegationId = null\)/);
  assert.match(approvalDelegationRunner, /const delegation = await readLatestDelegation\(pool, delegationId\)/);
  assert.match(approvalDelegationRunner, /Promise\.allSettled\(\[pool\.end\(\), browser\.close\(\)\]\)/);
  assert.match(approvalDelegationRunner, /async function cleanupFailedEngineDelegation\(\)/);
  assert.match(approvalDelegationRunner, /const engineFailures = \[\]/);
  assert.match(approvalDelegationRunner, /continuing with remaining engines/);
  assert.match(approvalDelegationRunner, /Cross-browser approval delegation smoke failed in/);
  assert.match(approvalDelegationRunner, /async function activateOrganization\(page\)[\s\S]*?await page\.waitForLoadState\("networkidle"\)[\s\S]*?switchButton\.click\(\)[\s\S]*?Active organization updated\./, "organization switching must wait for hydration and the client-side success notice");
  const delegationActivationStart = approvalDelegationRunner.indexOf("async function activateOrganization(page) {");
  const delegationActivationEnd = approvalDelegationRunner.indexOf("async function waitForPolicy(pool)", delegationActivationStart);
  const delegationActivation = approvalDelegationRunner.slice(delegationActivationStart, delegationActivationEnd);
  const activeOrganizationReady = delegationActivation.indexOf('await activeBadge.waitFor({ state: "visible"');
  const refreshRegistered = delegationActivation.indexOf("waitForOrganizationRouteRefresh(page, baseUrl)");
  const refreshSettled = delegationActivation.indexOf("const refreshResponse = await organizationRefresh;");
  const refreshValidated = delegationActivation.indexOf("assert.ok(refreshResponse.ok()");
  const sessionConfirmed = delegationActivation.indexOf("await waitForActiveOrganizationSession(page, organizationId)");
  assert.ok(
    delegationActivationStart >= 0 && delegationActivationEnd > delegationActivationStart &&
      refreshRegistered >= 0 && refreshSettled > refreshRegistered &&
      refreshValidated > refreshSettled && activeOrganizationReady > refreshValidated &&
      sessionConfirmed > activeOrganizationReady,
    "the delegation runner must validate the organization route refresh and canonical session before navigating to approval policy",
  );
  assert.ok(approvalDelegationRunner.includes("waitForOrganizationRouteRefresh"));
  assert.ok(approvalDelegationRunner.includes("waitForActiveOrganizationSession"));
  assert.ok(organizationSmokeHelpers.includes("export function waitForOrganizationRouteRefresh"));
  assert.ok(organizationSmokeHelpers.includes("export async function waitForActiveOrganizationSession"));
  assert.ok(!delegationActivation.slice(activeOrganizationReady).includes('waitForLoadState("networkidle")'),
    "the delegation runner must not use a later network-idle gap as a proxy for persisted active-organization state");

  assert.match(approvalDelegationRunner, /function findDelegationCard\(page, direction, status\)/);
  assert.match(approvalDelegationRunner, /findDelegationCard\(page, "Outgoing delegation", "Pending acceptance"\)/);
  assert.match(approvalDelegationRunner, /findDelegationCard\(page, "Incoming delegation", "Pending acceptance"\)/);
  assert.match(approvalDelegationRunner, /findDelegationCard\(page, "Outgoing delegation", "Active"\)/);
  assert.match(approvalDelegationRunner, /filter\(\{ has: page\.getByText\(\/Delegation accepted/);
  assert.match(approvalDelegationRunner, /filter\(\{ has: page\.getByText\(\/Delegation revoked/);
  const createAction = approvalDelegationRunner.indexOf("createForm.locator('button[type=");
  const pendingPersisted = approvalDelegationRunner.indexOf('waitForDelegationStatus(pool, "pending")');
  const acceptAction = approvalDelegationRunner.indexOf('getByRole("button", { name: "Accept", exact: true }).click()');
  const activePersisted = approvalDelegationRunner.indexOf('waitForDelegationStatus(pool, "active")');
  const revokeAction = approvalDelegationRunner.indexOf('getByRole("button", { name: "Confirm revocation", exact: true }).click()');
  const revokedPersisted = approvalDelegationRunner.indexOf('waitForDelegationStatus(pool, "revoked")');
  const declineAction = approvalDelegationRunner.indexOf('getByRole("button", { name: "Decline", exact: true }).click()');
  const declinedPersisted = approvalDelegationRunner.indexOf('waitForDelegationStatus(pool, "declined", declineGrant.id)');
  const forceExpiry = approvalDelegationRunner.indexOf("SET expires_at = created_at + INTERVAL '1 millisecond'");
  const expiredIncoming = approvalDelegationRunner.indexOf('findDelegationCard(page, "Incoming delegation", "Expired")');
  const replacementCreate = approvalDelegationRunner.indexOf("const replacementGrant = await createPendingDelegation(page, pool)");
  const expiredPersisted = approvalDelegationRunner.indexOf('waitForDelegationStatus(pool, "expired", expiringGrant.id)');
  const expiredAudit = approvalDelegationRunner.indexOf('"approval.delegation.expired"');
  const ownerExpiryRefresh = approvalDelegationRunner.indexOf('new URL("/dashboard/approvals?delegation-smoke-refresh=" + randomUUID(), baseUrl)');
  const ownerExpiryRefreshHydration = approvalDelegationRunner.indexOf('await page.waitForLoadState("networkidle");', ownerExpiryRefresh);
  const replacementOutgoing = approvalDelegationRunner.indexOf('findDelegationCard(page, "Outgoing delegation", "Pending acceptance")', expiredAudit);
  const replacementRevoke = approvalDelegationRunner.indexOf('replacementConfirmation.getByRole("button", { name: "Confirm revocation", exact: true }).click()');
  assert.ok(
    createAction >= 0 && pendingPersisted > createAction && acceptAction > pendingPersisted &&
      activePersisted > acceptAction && revokeAction > activePersisted && revokedPersisted > revokeAction &&
      declineAction > revokedPersisted && declinedPersisted > declineAction &&
      forceExpiry > declinedPersisted && expiredIncoming > forceExpiry &&
      replacementCreate > expiredIncoming && expiredPersisted > replacementCreate &&
      expiredAudit > expiredPersisted && ownerExpiryRefresh > expiredAudit &&
      ownerExpiryRefreshHydration > ownerExpiryRefresh && replacementOutgoing > ownerExpiryRefreshHydration &&
      replacementRevoke > replacementOutgoing,
    "the browser smoke must verify pending → accepted → revoked, pending → declined, and expired → replacement → revoked in sequence",
  );
});

test("the cross-browser quorum journey proves live revocation blocks an uncast delegated vote", () => {
  const phaseMarkers = [
    "// QA-016 phase 1:",
    "// QA-016 phase 2:",
    "// QA-016 phase 3:",
    "// QA-016 phase 4:",
    "// QA-016 phase 5:",
  ];
  const phasePositions = phaseMarkers.map((marker) => approvalQuorumRunner.indexOf(marker));
  assert.ok(
    phasePositions.every((position, index) =>
      position >= 0 && (index === 0 || position > phasePositions[index - 1]),
    ),
    "the QA-016 browser journey must retain its ordered, explicit lifecycle phase markers",
  );
  const scenarioStart = phasePositions[0];
  const scenarioEnd = approvalQuorumRunner.indexOf(
    'console.log(`${name}: live delegation revocation blocked the uncast delegate vote',
    scenarioStart,
  );
  assert.ok(scenarioEnd > scenarioStart, "the QA-016 scenario must be bounded by its completion assertion");
  const scenario = approvalQuorumRunner.slice(scenarioStart, scenarioEnd);
  assert.match(scenario, /waitForDelegatedGrant\(pool, delegation\.id, "revoked"\)/);
  assert.match(scenario, /assertDelegationAudit\(pool, delegation\.id, "approval\.delegation\.revoked", ownerId\)/);
  assert.match(scenario, /snapshotAfterRevocation\.rows, snapshotBeforeRevocation/);
  assert.match(scenario, /url\.searchParams\.get\("error"\) === "forbidden"/);
  assert.match(scenario, /new Set\(\[ownerId, secondAdminId\]\)/);
  assert.match(scenario, /revokedDecisions\.some\(\(row\) => row\.actor_id === delegateId\), false/);
});
test("the quorum smoke narrowly filters the WebKit Turbopack dev HMR client chunk diagnostic", () => {
  const helperStart = approvalQuorumRunner.indexOf("function knownWebKitDiagnostic(message) {");
  const helperEnd = approvalQuorumRunner.indexOf("\n}\n\nasync function register", helperStart);
  assert.ok(helperStart >= 0 && helperEnd > helperStart, "the WebKit diagnostic filter must remain a bounded helper");
  const helper = approvalQuorumRunner.slice(helperStart, helperEnd);
  assert.match(helper, /message\.startsWith\("ChunkLoadError: Failed to load chunk \/_next\/static\/chunks\/%5Bturbopack%5D_browser_dev_hmr-client_hmr-client_ts_"/);
  assert.match(helper, /message\.includes\(" from module \[turbopack\]\/browser\/dev\/hmr-client\/hmr-client\.ts"\)/);
  assert.match(helper, /resource\.startsWith\("sign-in\?registered=1&_rsc="/);
  assert.match(helper, /return false/);
  assert.match(helper, /resource\.startsWith\("dashboard\/approvals\?_rsc="/);
});

test("cross-browser revocation retains a previously committed delegated vote and audit", () => {
  const phase2 = approvalQuorumRunner.indexOf("// QA-016 phase 2:");
  const committedVotePhase = approvalQuorumRunner.indexOf("// QA-017 phase 1:", phase2);
  const phase3 = approvalQuorumRunner.indexOf("// QA-016 phase 3:", committedVotePhase);
  assert.ok(phase2 >= 0 && committedVotePhase > phase2 && phase3 > committedVotePhase,
    "QA-017 must verify committed-vote preservation after revocation and before the uncast-vote denial");
  const scenario = approvalQuorumRunner.slice(committedVotePhase, phase3);
  assert.match(scenario, /previouslyApprovedDelegatedRequest\.status, "approved"/);
  assert.match(scenario, /committedRequestId, delegatedSubmitted\.id/);
  assert.match(scenario, /assert\.deepStrictEqual\(committedSnapshotAfterRevocation\.rows, delegatedSnapshotResult\.rows/);
  assert.match(scenario, /assert\.deepStrictEqual\(committedDecisionAfterRevocation\.rows, delegatedDecisionResult\.rows/);
  assert.match(scenario, /assert\.deepStrictEqual\(committedVoteAuditAfterRevocation\.rows, delegatedVoteAudit\.rows/);
  assert.match(scenario, /ORDER BY id/);
  assert.match(scenario, /committedDecisionsAfterRevocation\.length, 2/);
  assert.match(scenario, /QA-015 approved disable must remain applied \(enabled=false\)/);
});

test("quorum browser harness verifies server-side sign-in and recovers one transient owner-policy render", () => {
  const signInStart = approvalQuorumRunner.indexOf("async function signIn(page, email) {");
  const signInEnd = approvalQuorumRunner.indexOf("async function signOut(", signInStart);
  const signIn = approvalQuorumRunner.slice(signInStart, signInEnd);
  assert.ok(signInStart >= 0 && signInEnd > signInStart);
  assert.ok(signIn.includes('window.location.pathname === "/profile" && body.includes(address)'));
  assert.ok(signIn.includes("async function fillAndSubmit()"));
  assert.ok(signIn.includes('form.auth-form[data-hydrated="true"]'),
    "the approval quorum smoke must wait for auth client hydration before submitting");
  assert.ok(signIn.includes('submit?.disabled && submit.textContent?.includes("Please wait")'));
  assert.ok(signIn.includes("if (!submitState && new URL(page.url()).pathname === \"/sign-in\")"));
  assert.ok(signIn.includes("Sign-in form submit handler did not activate"));
  assert.ok(signIn.includes("const profileUrl = new URL(\"/profile\", baseUrl).toString()"));
  assert.ok(signIn.includes('waitForLoadState("networkidle", { timeout: 5_000 })'));
  assert.ok(signIn.includes('await page.goto(profileUrl, { waitUntil: "domcontentloaded" })'));
  assert.ok(!signIn.includes("page.request.get(profileUrl)"),
    "sign-in must verify the authenticated profile in the browser rather than relying on a separate response body");
  const policyWaitStart = approvalQuorumRunner.indexOf("async function waitForOwnerPolicyForm(page) {");
  const policyWaitEnd = approvalQuorumRunner.indexOf("async function saveQuorumPolicy(", policyWaitStart);
  const policyWait = approvalQuorumRunner.slice(policyWaitStart, policyWaitEnd);
  assert.ok(policyWaitStart >= 0 && policyWaitEnd > policyWaitStart);
  assert.ok(policyWait.includes('policyForm.waitFor({ state: "visible", timeout: 30_000 })'));
  assert.ok(policyWait.includes('page.reload({ waitUntil: "domcontentloaded" })'));
  assert.ok(policyWait.includes("Owner approval policy form remained absent"));
});

test("QA-018 preserves the owner session through replacement-grant expiry and direct quorum completion", () => {
  const expiryPhase = approvalQuorumRunner.indexOf("// QA-018 phase 1:");
  const replacement = approvalQuorumRunner.indexOf("const replacementExpiryDelegation = await createDelegationForMember(page, pool)", expiryPhase);
  const ownerCompletion = approvalQuorumRunner.indexOf("The original request's two direct approvers can still complete its unchanged quorum.", replacement);
  assert.ok(expiryPhase >= 0 && replacement > expiryPhase && ownerCompletion > replacement);
  const replacementHandoff = approvalQuorumRunner.slice(expiryPhase, replacement);
  const completionHandoff = approvalQuorumRunner.slice(ownerCompletion, ownerCompletion + 450);
  assert.ok(replacementHandoff.includes("openAsForQA016(delegateEmail, ownerEmail)"),
    "the delegate must sign out before the owner creates the replacement grant");
  assert.ok(completionHandoff.includes("openAsForQA016(ownerEmail, ownerEmail)"),
    "the owner session must be retained when the owner casts the first direct vote");
});

test("cross-browser quorum journey denies an uncast delegated vote after grant expiry", () => {
  const phase5 = approvalQuorumRunner.indexOf("// QA-016 phase 5:");
  const expiryPhase = approvalQuorumRunner.indexOf("// QA-018 phase 1:");
  const expiryComplete = approvalQuorumRunner.indexOf(
    'console.log(`${name}: expired delegation blocked its uncast vote',
    expiryPhase,
  );
  assert.ok(phase5 >= 0 && expiryPhase > phase5 && expiryComplete > expiryPhase,
    "QA-018 must run after the revocation journey and remain a bounded browser phase");
  const scenario = approvalQuorumRunner.slice(expiryPhase, expiryComplete);
  for (const expected of [
    "createDelegationForMember(page, pool)",
    "const replacementExpiryDelegation = await createDelegationForMember(page, pool)",
    'waitForDelegatedGrant(pool, expiryDelegation.id, "active")',
    "expiredVoteSnapshotResult",
    'expiredDelegateSnapshot?.source, "delegated"',
    "expiredDelegateSnapshot?.delegation_id, expiryDelegation.id",
    "UPDATE public.approval_delegation SET expires_at = created_at + INTERVAL '1 millisecond'",
    'activeButExpiredGrant.rows[0]?.status, "active"',
    "activeButExpiredGrant.rows[0]?.deadline_due, true",
    "grantAfterDeniedVote",
    'grantAfterDeniedVote.rows[0]?.status, "active"',
    "grantAfterDeniedVote.rows[0]?.deadline_due, true",
    'url.searchParams.get("error") === "forbidden"',
    "Your organization role cannot perform that approval action.",
    "deniedExpiredVoteAudit.rowCount, 0",
    "snapshotAfterExpiredVoteDenial.rows, expiredVoteSnapshot",
    'waitForDelegatedGrant(pool, expiryDelegation.id, "expired")',
    "approval.delegation.expired",
    "approval-delegation-expiry",
    'assertDelegationAudit(pool, replacementExpiryDelegation.id, "approval.delegation.created", ownerId)',
    "the grantor retains direct approval authority after grant expiry",
    "direct quorum completion must preserve the original delegated snapshot",
    "only the two direct votes may complete quorum and apply the proposed disable",
  ]) {
    assert.ok(scenario.includes(expected), `QA-018 browser coverage must retain: ${expected}`);
  }
  assert.ok(scenario.includes("readDecisions(pool, expiredVoteSubmitted.id)).length, 0"),
    "expired delegated vote must not create a decision");
  assert.ok(scenario.includes("readConfiguration(pool, expiredVoteFixture), true"),
    "expired delegated vote must not apply the pending configuration");
  assert.ok(scenario.includes("expiredVoteDecisions.some((row) => row.actor_id === delegateId), false"),
    "only the direct approvers may appear in the completed decisions");
  const activeBeforeVote = scenario.indexOf("activeButExpiredGrant");
  const deniedVote = scenario.indexOf('url.searchParams.get("error") === "forbidden"');
  const replacementGrantCreation = scenario.indexOf("const replacementExpiryDelegation = await createDelegationForMember(page, pool)");
  const lazyExpiry = scenario.indexOf('waitForDelegatedGrant(pool, expiryDelegation.id, "expired")');
  const firstDirectVote = scenario.indexOf("the grantor retains direct approval authority after grant expiry");
  const finalDirectVote = scenario.indexOf("only the two direct votes may complete quorum and apply the proposed disable");
  assert.ok(activeBeforeVote >= 0 && deniedVote > activeBeforeVote && replacementGrantCreation > deniedVote &&
    lazyExpiry > replacementGrantCreation && firstDirectVote > lazyExpiry && finalDirectVote > firstDirectVote,
    "QA-018 must prove the DB deadline denies first, lazy expiry is audited, and direct quorum completes afterward");
});

test("the quorum journey synchronizes the form and verifies the saved policy before database persistence", () => {
  assert.ok(dashboardForms.includes('data-hydrated={hydrated ? "true" : "false"}'));
  assert.ok(dashboardForms.includes("data-expiry-days={selectedExpiryDays}"));

  const saveStart = approvalQuorumRunner.indexOf("async function saveQuorumPolicy(pool, page, requiredApprovals)");
  const saveEnd = approvalQuorumRunner.indexOf("async function saveDelegatedQuorumPolicy", saveStart);
  const save = approvalQuorumRunner.slice(saveStart, saveEnd);
  assert.ok(saveStart >= 0 && saveEnd > saveStart);
  const hydration = save.indexOf("await waitForPolicyFormHydration(page)");
  const selection = save.indexOf("selectOption(String(requiredApprovals))");
  const controlledState = save.indexOf("await waitForPolicyFormValues(page, {");
  const submit = save.indexOf('await policyForm.locator(\'button[type="submit"]\').click()');
  const confirmation = save.indexOf("await waitForPolicySaveResult(page, {");
  const persisted = save.indexOf("await waitForPolicy(pool, requiredApprovals)");
  assert.ok(
    hydration >= 0 && selection > hydration && controlledState > selection &&
      submit > controlledState && confirmation > submit && persisted > confirmation,
    "the quorum smoke must wait for hydration and selected state, then confirm the saved policy before checking PostgreSQL",
  );

  const delegatedStart = approvalQuorumRunner.indexOf("async function saveDelegatedQuorumPolicy");
  const delegatedEnd = approvalQuorumRunner.indexOf("async function createDelegationForMember", delegatedStart);
  const delegated = approvalQuorumRunner.slice(delegatedStart, delegatedEnd);
  assert.ok(delegated.includes("delegationEnabled: true"));
  assert.ok(delegated.includes("await waitForPolicyFormHydration(page)"));
  assert.ok(delegated.includes("await waitForPolicyFormValues(page, {"));
  assert.ok(delegated.includes("await waitForPolicySaveResult(page, {"));
});


test("the lifecycle policy setup uses the shared synchronization contract before persistence", () => {
  assert.ok(dashboardForms.includes('data-hydrated={hydrated ? "true" : "false"}'));
  assert.ok(dashboardForms.includes("data-expiry-days={selectedExpiryDays}"));
  const setupStart = approvalLifecycleRunner.indexOf("async function ensureSingleApprovalPolicy(pool, page) {");
  const setupEnd = approvalLifecycleRunner.indexOf("async function seedLifecycleFixture", setupStart);
  const setup = approvalLifecycleRunner.slice(setupStart, setupEnd);
  assert.ok(setupStart >= 0 && setupEnd > setupStart);
  const hydration = setup.indexOf("await waitForPolicyFormHydration(page)");
  const values = setup.indexOf("await waitForPolicyFormValues(page, {");
  const submit = setup.indexOf('await policyForm.locator(\'button[type="submit"]\').click()');
  const confirmation = setup.indexOf("await waitForPolicySaveResult(page, {");
  const persistence = setup.indexOf("FROM public.approval_policy WHERE organization_id = $1");
  assert.ok(
    hydration >= 0 && values > hydration && submit > values &&
      confirmation > submit && persistence > confirmation,
    "the lifecycle smoke must verify hydrated field state and the exact server confirmation before checking persistence",
  );
});

test("approval browser journeys share policy helpers and fail closed on pending registration", () => {
  for (const helperName of [
    "waitForPolicyFormHydration",
    "waitForPolicyFormValues",
    "waitForPolicySaveResult",
  ]) {
    assert.ok(approvalTestHelpers.includes(`export async function ${helperName}`));
    assert.ok(approvalLifecycleRunner.includes(helperName));
    assert.ok(approvalQuorumRunner.includes(helperName));
  }

  const registerStart = approvalQuorumRunner.indexOf("async function register({");
  const registerEnd = approvalQuorumRunner.indexOf("\nasync function readUserId", registerStart);
  const registerBody = approvalQuorumRunner.slice(registerStart, registerEnd);
  const firstSubmit = registerBody.indexOf("let submissionState = await submitRegistration();");
  const pendingWait = registerBody.indexOf("await waitForPendingRegistration()", firstSubmit);
  const persistedCheck = registerBody.indexOf("await waitForPersistedAccount()", pendingWait);
  const retry = registerBody.indexOf(
    "submissionState = await submitRegistration();",
    firstSubmit + "let submissionState = await submitRegistration();".length,
  );
  assert.ok(registerStart >= 0 && registerEnd > registerStart);
  assert.ok(
    firstSubmit >= 0 && pendingWait > firstSubmit && persistedCheck > pendingWait && retry > persistedCheck,
    "registration must settle an in-flight submit and check persistence before retrying",
  );
  assert.ok(registerBody.includes("refusing to retry an unresolved submission"),
    "an unknown submission outcome must never trigger a duplicate registration attempt");
});


test("QA-019 verifies the operator-only operations dashboard boundary in all browsers", () => {
  assert.match(workflow, /PLATFORM_OPERATOR_USER_IDS: "invalid operator id"/);
  assert.match(browserRunner, /\{ name: "Chromium", browserType: chromium \}/);
  assert.match(browserRunner, /\{ name: "Firefox", browserType: firefox \}/);
  assert.match(browserRunner, /\{ name: "WebKit", browserType: webkit \}/);
  assert.match(browserRunner, /new URL\("\/operations", baseUrl\)/);
  assert.match(browserRunner, /operationsRedirect\.searchParams\.get\("callbackURL"\),\s*"\/operations"/);
  assert.match(browserRunner, /operationsDeniedResponse\?\.status\(\),\s*404/);
  assert.match(browserRunner, /Operations overview\|API liveness\|API readiness\|HTTP metrics/);
  const operatorGate = operationsDashboardPage.indexOf(
    "if (!isPlatformOperatorId(session.user.id)) notFound();",
  );
  const snapshotLoad = operationsDashboardPage.indexOf(
    "const snapshot = await loadOperationsSnapshot();",
  );
  assert.ok(
    operatorGate >= 0 && snapshotLoad > operatorGate,
    "operator authorization must run before any operations health or metrics probe",
  );
});

test("QA-021 verifies allowlisted operator access and safe operations status rendering in all browsers", () => {
  assert.match(workflow, /MULTI_BROWSER_OPERATIONS_OPERATOR_E2E: "true"/);
  assert.match(workflow, /PLATFORM_OPERATOR_USER_IDS: "invalid operator id"/);
  assert.match(smokeRunner, /MULTI_BROWSER_OPERATIONS_OPERATOR_E2E:-false/);
  assert.match(smokeRunner, /source tooling\/operations-operator-smoke-setup\.sh/);
  assert.match(smokeRunner, /setup_operations_operator_smoke/);
  assert.match(operationsOperatorSetup, /kill -TERM "\$web_pid"/);
  assert.match(operationsOperatorSetup, /wait_for_web_port_release "\$WEB_PORT"/);
  assert.match(operationsOperatorSetup, /PLATFORM_OPERATOR_USER_IDS="\$operator_id"/);
  assert.match(operationsOperatorSetup, /wait_for_http/);
  assert.match(operationsOperatorSetup, /PORT="\$WEB_PORT" node tooling\/start-web\.mjs dev/);
  assert.doesNotMatch(operationsOperatorSetup, /node_modules\/next\/dist\/bin\/next dev/);
  assert.match(operationsOperatorSetup, /multi-browser-operations-operator-smoke\.mjs/);
  assert.match(operationsOperatorFixture, /127\.0\.0\.1/);
  assert.match(operationsOperatorFixture, /\/api\/auth\/sign-up\/email/);
  assert.match(operationsOperatorFixture, /sign-in\/email/);
  assert.match(operationsOperatorFixture, /sign-up\/email/);
  assert.match(operationsOperatorFixture, /verifiedSignIn/);
  assert.match(operationsOperatorFixture, /verifyAccountEmail/);
  assert.match(operationsOperatorFixture, /process\.stdout\.write\(operatorId/);
  for (const engine of ["Chromium", "Firefox", "WebKit"]) {
    assert.ok(operationsOperatorRunner.includes(`name: "${engine}", browserType:`));
  }
  assert.match(operationsOperatorRunner, /operationsResponse\?\.status\(\),\s*200/);
  assert.match(operationsOperatorRunner, /operations-status-healthy/);
  assert.match(operationsOperatorRunner, /"Not configured"/);
  assert.match(operationsOperatorRunner, /OPERATIONS_FORM_HYDRATION_TIMEOUT_MS/);
  assert.match(operationsOperatorRunner, /OPERATIONS_SIGN_IN_REDIRECT_TIMEOUT_MS/);
  assert.match(operationsOperatorRunner, /OPERATIONS_DASHBOARD_HEADING_TIMEOUT_MS/);
  assert.match(operationsOperatorRunner, /Known CI-only Next.js development-server diagnostic in WebKit/);
  assert.match(operationsOperatorRunner, /OPS_DASHBOARD_API_METRICS_TOKEN/);
  const operatorGate = operationsDashboardPage.indexOf(
    "if (!isPlatformOperatorId(session.user.id)) notFound();",
  );
  const snapshotLoad = operationsDashboardPage.indexOf(
    "const snapshot = await loadOperationsSnapshot();",
  );
  assert.ok(operatorGate >= 0 && snapshotLoad > operatorGate,
    "the operator check must precede health and metrics probes");
});

test("QA-022 verifies configured operations metrics rendering and server-only scrape credentials", () => {
  assert.match(workflow, /MULTI_BROWSER_OPERATIONS_METRICS_E2E: "true"/);
  assert.match(workflow, /API_METRICS_ENABLED: "true"/);
  assert.match(workflow, /API_METRICS_TOKEN: "ci-only-metrics-token-with-at-least-32-chars"/);
  assert.match(workflow, /OPS_DASHBOARD_API_METRICS_TOKEN: "ci-only-metrics-token-with-at-least-32-chars"/);
  assert.match(operationsOperatorSetup, /env -u API_METRICS_TOKEN/);
  assert.match(
    operationsOperatorSetup,
    /if \[\[ "\$metrics_mode" == "configured" \]\]; then[\s\S]*?env -u API_METRICS_TOKEN \\\s*NODE_ENV=development[\s\S]*?OPS_DASHBOARD_API_METRICS_TOKEN="\$OPS_DASHBOARD_API_METRICS_TOKEN"[\s\S]*?else[\s\S]*?env -u API_METRICS_TOKEN -u OPS_DASHBOARD_API_METRICS_TOKEN/u,
    "configured mode must pass only the server-side scrape token, while unconfigured mode must remove both metrics tokens",
  );
  assert.match(operationsOperatorSetup, /multi-browser-operations-operator-smoke\.mjs/);
  assert.match(operationsOperatorSetup, /multi-browser-operations-metrics-smoke\.mjs/);
  assert.match(operationsOperatorSetup, /API_METRICS_ENABLED/);
  assert.match(operationsOperatorSetup, /API_METRICS_TOKEN/);
  assert.match(operationsOperatorSetup, /OPS_DASHBOARD_API_METRICS_TOKEN/);
  for (const engine of ["Chromium", "Firefox", "WebKit"]) {
    assert.ok(operationsMetricsRunner.includes('name: "' + engine + '", browserType:'));
  }
  assert.match(operationsMetricsRunner, /"Available"/);
  assert.match(operationsMetricsRunner, /Requests since process start/);
  assert.match(operationsMetricsRunner, /HTTP 5xx responses/);
  assert.match(operationsMetricsRunner, /5xx share of requests/);
  assert.match(operationsMetricsRunner, /Active requests at scrape/);
  assert.match(operationsMetricsRunner, /Estimated p95 upper bucket/);
  assert.match(operationsMetricsRunner, /OPS_DASHBOARD_API_METRICS_TOKEN/);
  assert.match(operationsMetricsRunner, /http_server_requests_total/);
  assert.match(operationsMetricsRunner, /browserRequests/);
});

test("QA-023 verifies safe organization invitation resend across Chromium, Firefox and WebKit", () => {
  assert.match(workflow, /MULTI_BROWSER_INVITATION_RESEND_E2E: "true"/);
  assert.match(workflow, /ORGANIZATION_INVITATION_EMAIL_MODE: "stub"/);
  assert.match(smokeRunner, /MULTI_BROWSER_INVITATION_RESEND_E2E:-false/);
  assert.match(smokeRunner, /multi-browser-invitation-resend-smoke\.mjs/);
  assert.match(invitationResendRunner, /expectedPlaywrightVersion = "1\.65\.2"/);
  for (const engine of ["Chromium", "Firefox", "WebKit"]) {
    assert.ok(invitationResendRunner.includes('name: "' + engine + '", browserType:'));
  }
  assert.match(invitationResendRunner, /127\.0\.0\.1/);
  assert.match(invitationResendRunner, /ORGANIZATION_INVITATION_EMAIL_MODE/);
  assert.match(invitationResendRunner, /verifyAccountEmail/);
  assert.match(invitationResendRunner, /A new invitation email was sent\./);
  assert.match(invitationResendRunner, /Expired invitations cannot be resent/);
  assert.match(invitationResendRunner, /issued more than one resend fetch for two synchronous click events/);
  assert.match(invitationResendRunner, /issued another resend fetch after the UI disabled the control/);
  assert.match(invitationResendRunner, /SELECT "status", "expiresAt" FROM auth\.invitation/);
  assert.match(workflow, /QA_023_DISPOSABLE_DATABASE_ACK: "true"/);
  assert.match(invitationResendRunner, /QA_023_DISPOSABLE_DATABASE_ACK/);
  assert.match(invitationResendRunner, /new URL\(databaseUrl\)/);
  assert.match(invitationResendRunner, /loopback PostgreSQL/);
  assert.match(invitationResendRunner, /resolveCompletion\(\{[\s\S]*?error:/);
  assert.match(invitationResendRunner, /Promise\.race/);
  assert.match(invitationResendRunner, /const engineErrors = \[\]/);
  assert.match(invitationResendRunner, /DELETE FROM auth\.session/);
  assert.match(invitationResendRunner, /DELETE FROM auth\.account/);
  assert.match(invitationResendRunner, /pool\.end\(\);[\s\S]*?catch \(error\)/);
  assert.match(invitationResendRunner, /resend API accepted an expired invitation ID/);
});

test("approval cancellation smoke waits for the client control to hydrate", () => {
  assert.match(
    dashboardForms,
    /const \[hydrated, setHydrated\] = useState\(false\);[\s\S]*?setHydrated\(true\)/,
  );
  assert.match(dashboardForms, /data-hydrated=\{hydrated \? "true" : "false"\}/);
  assert.match(
    approvalLifecycleRunner,
    /button\.dashboard-danger-submit\[data-hydrated="true"\]/,
  );
});

test("AUTH-010 requires verified email before all disposable browser sign-ins", () => {
  assert.match(emailVerificationFixture, /send-verification-email/);
  assert.match(emailVerificationFixture, /verify-email/);
  assert.match(emailVerificationFixture, /destination\.origin, origin/);
  for (const runner of [
    browserRunner,
    approvalDashboardRunner,
    approvalPolicyRunner,
    approvalLifecycleRunner,
    projectFlagLifecycleRunner,
    approvalDelegationRunner,
    approvalQuorumRunner,
    operationsOperatorFixture,
  ]) {
    assert.match(runner, /verifyAccountEmail/);
  }
  assert.match(browserRunner, /Email verified/);
  assert.match(operationsOperatorFixture, /BETTER_AUTH_SECRET/);
});


test("QA-024 verifies invitation cancellation confirmation and persistence across all browser engines", () => {
  const smokeStepStart = workflow.indexOf(
    "- name: Smoke test API and authenticated approval dashboard in Chromium",
  );
  const smokeStepEnd = workflow.indexOf("\n      - name:", smokeStepStart + 1);
  assert.ok(smokeStepStart >= 0 && smokeStepEnd > smokeStepStart);
  const invitationSmokeStep = workflow.slice(smokeStepStart, smokeStepEnd);
  const smokeEnvStart = invitationSmokeStep.indexOf("\n        env:\n");
  const smokeRunStart = invitationSmokeStep.indexOf("\n        run:", smokeEnvStart);
  assert.ok(smokeEnvStart >= 0 && smokeRunStart > smokeEnvStart);
  const invitationSmokeEnv = invitationSmokeStep.slice(smokeEnvStart, smokeRunStart);
  assert.match(invitationSmokeEnv, /^          QA_023_DISPOSABLE_DATABASE_ACK: "true"$/m);
  assert.match(invitationSmokeEnv, /^          QA_024_DISPOSABLE_DATABASE_ACK: "true"$/m);

  const acknowledgementStepStart = workflow.indexOf(
    "- name: Verify invitation browser tests acknowledge disposable PostgreSQL",
  );
  const acknowledgementStepEnd = workflow.indexOf("\n      - name:", acknowledgementStepStart + 1);
  assert.ok(acknowledgementStepStart >= 0 && acknowledgementStepEnd > acknowledgementStepStart);
  const acknowledgementStep = workflow.slice(acknowledgementStepStart, acknowledgementStepEnd);
  assert.match(acknowledgementStep, /QA_023_DISPOSABLE_DATABASE_ACK/);
  assert.match(acknowledgementStep, /QA_024_DISPOSABLE_DATABASE_ACK/);
  assert.match(acknowledgementStep, /QA_023_DISPOSABLE_DATABASE_ACK=true is required for disposable PostgreSQL/);
  assert.match(acknowledgementStep, /QA_024_DISPOSABLE_DATABASE_ACK=true is required for disposable PostgreSQL/);
  assert.ok(acknowledgementStepEnd < smokeStepStart);

  assert.ok(smokeRunner.includes("QA-024 cancellation browser smoke requires QA_024_DISPOSABLE_DATABASE_ACK=true."));
  const acknowledgementGuard = smokeRunner.indexOf(
    "QA-024 cancellation browser smoke requires QA_024_DISPOSABLE_DATABASE_ACK=true.",
  );
  const smokePreflight = smokeRunner.indexOf("node --input-type=module <<'NODE'");
  assert.ok(
    acknowledgementGuard >= 0 && smokePreflight > acknowledgementGuard,
    "the disposable-database acknowledgement must fail before smoke preflight or app startup",
  );

  assert.match(invitationResendRunner, /QA_024_DISPOSABLE_DATABASE_ACK/);
  assert.match(invitationResendRunner, /async function keepInvitation\(page, email\)/);
  assert.match(
    invitationResendRunner,
    /confirmButton\.waitFor\(\{\s*state:\s*"hidden",\s*timeout:\s*10_000\s*\}\)/,
  );
  assert.match(invitationResendRunner, /async function getInvitationStatus\(invitationId\)/);
  assert.match(invitationResendRunner, /async function performCancellation\(page, email\)/);
  assert.match(
    invitationResendRunner,
    /confirmButton\.waitFor\(\{\s*state:\s*"visible",\s*timeout:\s*10_000\s*\}\)/,
  );
  assert.match(invitationResendRunner, /async function verifyDatabaseState\(cancelFixture, keepFixture, engineName\)/);

  const journeyStart = invitationResendRunner.indexOf(
    "async function verifyCancellationJourney(page, engineName)",
  );
  const journeyEnd = invitationResendRunner.indexOf("\nasync function runEngine", journeyStart);
  assert.ok(journeyStart >= 0 && journeyEnd > journeyStart);
  const journey = invitationResendRunner.slice(journeyStart, journeyEnd);
  const keepIndex = journey.indexOf("await keepInvitation(page, cancelEmail)");
  const pendingCheckIndex = journey.indexOf("await verifyInvitationPending(cancelFixture, engineName)");
  const cancelIndex = journey.indexOf("await performCancellation(page, cancelEmail)");
  const databaseCheckIndex = journey.indexOf(
    "await verifyDatabaseState(cancelFixture, keepFixture, engineName)",
  );
  const refreshCheckIndex = journey.indexOf(
    "await verifyCancellationRefresh(page, cancelEmail, keepEmail, engineName)",
  );
  assert.ok(
    keepIndex >= 0 &&
      pendingCheckIndex > keepIndex &&
      cancelIndex > pendingCheckIndex &&
      databaseCheckIndex > cancelIndex &&
      refreshCheckIndex > databaseCheckIndex,
    "the scenario must verify Keep before cancellation, then DB state, then refresh persistence",
  );
  assert.match(journey, /keptAfterDismissalCard\.waitFor/);
  assert.match(journey, /Invitation canceled\./);
  assert.match(journey, /invitationCard\(page, keepEmail\)\.waitFor/);

  assert.match(invitationResendRunner, /name: "Keep invitation"/);
  assert.match(invitationResendRunner, /name: "Confirm cancellation"/);
  assert.match(invitationResendRunner, /Invitation canceled\./);
  assert.match(invitationResendRunner, /canceled\.rows\[0\]\.status,\s*"canceled"/);
  assert.match(invitationResendRunner, /kept\.rows\[0\]\.status,\s*"pending"/);
  assert.match(invitationResendRunner, /Cross-browser organization invitation resend and cancellation smoke passed/);
});

test("the quorum journey waits for organization refresh before its next browser navigation", () => {
  const activationStart = approvalQuorumRunner.indexOf("async function activateOrganization(page) {");
  const activationEnd = approvalQuorumRunner.indexOf("async function waitForPolicy", activationStart + 1);
  const activation = approvalQuorumRunner.slice(activationStart, activationEnd);
  const activeBadge = activation.indexOf('await activeBadge.waitFor({ state: "visible"');
  const networkIdle = activation.indexOf('await page.waitForLoadState("networkidle")');
  assert.ok(
    activationStart >= 0 && activationEnd > activationStart &&
      activeBadge >= 0 && networkIdle > activeBadge,
    "the quorum runner must let the active-organization RSC refresh settle before navigating again",
  );
});

test("the project and flag lifecycle waits for organization page navigation to settle", () => {
  const activationStart = projectFlagLifecycleRunner.indexOf("async function activateOrganization(page) {");
  const activationEnd = projectFlagLifecycleRunner.indexOf("async function runEngine", activationStart + 1);
  const activation = projectFlagLifecycleRunner.slice(activationStart, activationEnd);
  const activeBadge = activation.indexOf('await activeBadge.waitFor({ state: "visible"');
  const networkIdle = activation.indexOf('await page.waitForLoadState("networkidle")');
  assert.ok(
    activationStart >= 0 && activationEnd > activationStart &&
      activeBadge >= 0 && networkIdle > activeBadge,
    "the project/flag runner must settle the organization page before dashboard navigation",
  );
});

test("the invitation resend journey settles organization refresh before navigating to invitation cards", () => {
  const activationStart = invitationResendRunner.indexOf("async function activateOrganization(page) {");
  const activationEnd = invitationResendRunner.indexOf("async function seedInvitation", activationStart + 1);
  const activation = invitationResendRunner.slice(activationStart, activationEnd);
  const activeBadge = activation.indexOf('await active.waitFor({ state: "visible"');
  const networkIdle = activation.indexOf('await page.waitForLoadState("networkidle")');
  assert.ok(
    activationStart >= 0 && activationEnd > activationStart &&
      activeBadge >= 0 && networkIdle > activeBadge,
    "the invitation runner must settle the active-organization RSC refresh before reloading organizations",
  );
});

test("pending-invitation catalog validation expands PostgreSQL index vectors in key order", () => {
  assert.ok(pendingInvitationIndex.includes("FROM unnest(i.indkey) WITH ORDINALITY AS key(attnum, ordinal)"));
  assert.ok(pendingInvitationIndex.includes("FROM unnest(i.indoption) WITH ORDINALITY AS options(option_value, ordinal)"));
  assert.ok(pendingInvitationIndex.includes("FROM unnest(i.indclass) WITH ORDINALITY AS classes(class_oid, ordinal)"));
  assert.ok(pendingInvitationIndex.includes("LEFT JOIN pg_attribute AS attribute"));
  assert.ok(pendingInvitationIndex.includes("attribute.attnum = key.attnum"));
  assert.ok(pendingInvitationIndex.includes("ORDER BY key.ordinal"));
  assert.ok(pendingInvitationIndex.includes("(i.indexprs IS NULL) AS has_no_expressions"));
  assert.ok(pendingInvitationIndex.includes("opclass.oid = classes.class_oid"));
  assert.ok(!pendingInvitationIndex.includes("regexp_split_to_table"));
});

test("approval lifecycle smoke correlates WebKit and Firefox RSC errors with real request recovery", () => {
  assert.ok(approvalLifecycleRunner.includes("classifyRscStreamFailure"));
  assert.ok(approvalLifecycleRunner.includes("function knownRscFallbackPath(requestUrl)"));
  assert.ok(approvalLifecycleRunner.includes('url.searchParams.has("_rsc")'));
  assert.ok(approvalLifecycleRunner.includes('page.on("request"'));
  assert.ok(approvalLifecycleRunner.includes('page.on("requestfailed"'));
  assert.ok(approvalLifecycleRunner.includes('page.on("requestfinished"'));
  assert.ok(approvalLifecycleRunner.includes('page.on("response"'));
  assert.ok(approvalLifecycleRunner.includes("successfulDocumentResponses"));
  assert.ok(approvalLifecycleRunner.includes("failedRscRequests"));
  assert.ok(approvalLifecycleRunner.includes('error.message === "Load failed"'));
  assert.ok(approvalLifecycleRunner.includes('error.message === "Error in input stream"'));
  assert.ok(approvalLifecycleRunner.includes("Unrecovered"));
  assert.ok(!approvalLifecycleRunner.includes("pageErrors.push(error.message);\n    });"),
    "the lifecycle smoke must classify known stream failures before treating them as fatal");
});

test("approval delegation smoke correlates RSC failures with exact requests and safe navigation recovery", () => {
  assert.ok(approvalDelegationRunner.includes("classifyRscStreamFailure"));
  assert.ok(approvalDelegationRunner.includes("waitForOrganizationRouteRefresh(page, baseUrl)"));
  assert.ok(approvalDelegationRunner.includes("waitForActiveOrganizationSession(page, organizationId)"));
  assert.ok(approvalDelegationRunner.includes('page.on("request"'));
  assert.ok(approvalDelegationRunner.includes('page.on("requestfailed"'));
  assert.ok(approvalDelegationRunner.includes('page.on("requestfinished"'));
  assert.ok(approvalDelegationRunner.includes('page.on("response"'));
  assert.ok(approvalDelegationRunner.includes("rscRequestStarts"));
  assert.ok(approvalDelegationRunner.includes("failedAt: Date.now()"));
  assert.ok(approvalDelegationRunner.includes("successfulDocumentResponses"));
  assert.ok(approvalDelegationRunner.includes('error.message === "Load failed"'));
  assert.ok(approvalDelegationRunner.includes('error.message === "Error in input stream"'));
  assert.ok(approvalDelegationRunner.includes('name === "Firefox"'));
  assert.ok(!approvalDelegationRunner.includes('Math.abs(request.at - failure.at) <= 15_000'));
  assert.ok(!approvalDelegationRunner.includes('await page.waitForLoadState("networkidle");\n}\n\nasync function waitForPolicy'),
    "organization activation must use explicit route/session signals, not networkidle");
});

test("RSC failure classification accepts only a correlated same-route fallback or a superseding app navigation", () => {
  const failure = { at: 10_000 };
  const failedRscRequests = [{ pathname: "/organizations", failedAt: 10_100 }];
  const sameRoute = classifyRscStreamFailure({
    failure,
    failedRscRequests,
    successfulDocumentResponses: [{ pathname: "/organizations", at: 10_500 }],
  });
  assert.equal(sameRoute.kind, "same-route-fallback");

  const superseded = classifyRscStreamFailure({
    failure,
    failedRscRequests,
    successfulDocumentResponses: [{ pathname: "/dashboard/approvals", at: 10_700 }],
  });
  assert.equal(superseded.kind, "superseded-navigation");
  assert.equal(superseded.requestPath, "/organizations");
  assert.equal(superseded.navigationPath, "/dashboard/approvals");

  const unrelatedFailure = classifyRscStreamFailure({
    failure,
    failedRscRequests: [{ pathname: "/profile", failedAt: 16_000 }],
    successfulDocumentResponses: [{ pathname: "/dashboard/approvals", at: 16_500 }],
  });
  assert.equal(unrelatedFailure.kind, "unrecovered");
  assert.match(unrelatedFailure.reason, /no failed same-origin RSC request/);

  const staleDocument = classifyRscStreamFailure({
    failure,
    failedRscRequests,
    successfulDocumentResponses: [{ pathname: "/organizations", at: 9_900 }],
  });
  assert.equal(staleDocument.kind, "unrecovered");
  assert.match(staleDocument.reason, /no successful document navigation/);
});
