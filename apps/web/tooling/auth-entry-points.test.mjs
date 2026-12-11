import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { resolveOrganizationInvitationPermissions } from "../lib/organization-invitation-permissions.mjs";
import {
  buildPendingOrganizationInvitationQuery,
  createBetterAuthInvitationPermissionChecker,
  createPendingOrganizationInvitationManagerService,
} from "../lib/pending-organization-invitation-manager.mjs";

import {
  emailAndPasswordConfiguration,
  emailVerificationConfiguration,
  passwordResetConfiguration,
} from "../lib/auth-methods.ts";

import {
  authRequestErrorMessage,
  normalizeAuthCallbackURL,
  normalizeAuthEmail,
  validateRegistrationInput,
  validateSignInInput,
  validatePasswordResetInput,
  validatePasswordResetRequestInput,
} from "../lib/auth-form-validation.ts";

const authFormSource = await readFile(new URL("../components/auth-form.tsx", import.meta.url), "utf8");
const verificationPageSource = await readFile(new URL("../app/email-verified/page.tsx", import.meta.url), "utf8");
const verificationButtonSource = await readFile(new URL("../components/send-verification-email-button.tsx", import.meta.url), "utf8");
const organizationsPageSource = await readFile(new URL("../app/organizations/page.tsx", import.meta.url), "utf8");
const authConfigSource = await readFile(new URL("../lib/auth-config.ts", import.meta.url), "utf8");
const invitationManagerServiceSource = await readFile(new URL("../lib/pending-organization-invitation-manager.mjs", import.meta.url), "utf8");
const authExportSource = await readFile(new URL("../lib/auth.ts", import.meta.url), "utf8");
const invitationManagerSource = await readFile(new URL("../components/organization-invitation-manager.tsx", import.meta.url), "utf8");
const invitationManagerStateSource = await readFile(new URL("../lib/organization-invitation-manager-state.mjs", import.meta.url), "utf8");
const invitationResendRouteSource = await readFile(new URL("../app/api/organizations/invitations/resend/route.ts", import.meta.url), "utf8");

test("enables email/password auth with an explicit password policy", () => {
  assert.deepEqual(emailAndPasswordConfiguration, {
    enabled: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    autoSignIn: false,
    requireEmailVerification: true,
  });
});

test("sends a time-bounded verification link after registration without auto-sign-in", () => {
  assert.deepEqual(emailVerificationConfiguration, {
    sendOnSignUp: true,
    sendOnSignIn: false,
    autoSignInAfterVerification: false,
    expiresIn: 60 * 60,
  });
});

test("requires verification before sign-in and offers a safe resend path", () => {
  assert.match(authFormSource, /EMAIL_NOT_VERIFIED/);
  assert.match(authFormSource, /SendVerificationEmailButton/);
  assert.match(authFormSource, /\/email-verified\?callbackURL=/);
  assert.match(verificationButtonSource, /authClient\.sendVerificationEmail/);
  assert.match(verificationPageSource, /normalizeAuthCallbackURL/);
  assert.match(verificationPageSource, /Continue to sign in/);
  assert.match(verificationPageSource, /Verification link could not be used/);
  assert.match(verificationPageSource, /invalid or expired/);
  assert.match(verificationPageSource, /referrer: "no-referrer"/);
});

test("normalizes surrounding email whitespace without changing the address", () => {
  assert.equal(normalizeAuthEmail("  person@example.com  "), "person@example.com");
});

test("accepts valid registration input", () => {
  assert.equal(
    validateRegistrationInput({
      name: "Example Person",
      email: "person@example.com",
      password: "correct-horse-battery",
      confirmPassword: "correct-horse-battery",
    }),
    null,
  );
});

test("rejects invalid names, short or long passwords, and mismatched passwords", () => {
  const valid = {
    name: "Example Person",
    email: "person@example.com",
    password: "correct-horse-battery",
    confirmPassword: "correct-horse-battery",
  };

  assert.match(
    validateRegistrationInput({ ...valid, name: " " }) ?? "",
    /name/i,
  );
  assert.match(
    validateRegistrationInput({
      ...valid,
      password: "short",
      confirmPassword: "short",
    }) ?? "",
    /password between/i,
  );
  assert.match(
    validateRegistrationInput({
      ...valid,
      password: "p".repeat(129),
      confirmPassword: "p".repeat(129),
    }) ?? "",
    /password between/i,
  );
  assert.match(
    validateRegistrationInput({
      ...valid,
      confirmPassword: "different-password",
    }) ?? "",
    /do not match/i,
  );
});

test("rejects missing or overlong email values", () => {
  assert.match(
    validateRegistrationInput({
      name: "Example Person",
      email: " ",
      password: "correct-horse-battery",
      confirmPassword: "correct-horse-battery",
    }) ?? "",
    /email/i,
  );
  assert.match(
    validateSignInInput({ email: "a".repeat(255), password: "long-enough" }) ?? "",
    /email/i,
  );
});

test("accepts sign-in input without imposing registration policy on an existing password", () => {
  assert.equal(
    validateSignInInput({
      email: "person@example.com",
      password: "legacy-password",
    }),
    null,
  );
});

test("returns generic error messages for sign-in and sign-up failures", () => {
  assert.match(authRequestErrorMessage("sign-in", 401), /check your email and password/i);
  assert.match(authRequestErrorMessage("sign-up", 422), /registration could not be completed/i);
  assert.match(authRequestErrorMessage("sign-in", 500), /database schema has been migrated/i);
  assert.match(authRequestErrorMessage("sign-up"), /could not be reached/i);
});


test("keeps same-origin callback paths including invitation query parameters", () => {
  assert.equal(
    normalizeAuthCallbackURL("/accept-invitation?invitationId=invite_123"),
    "/accept-invitation?invitationId=invite_123",
  );
});

test("rejects external, protocol-relative and backslash callback URLs", () => {
  assert.equal(normalizeAuthCallbackURL("https://attacker.example"), "/");
  assert.equal(normalizeAuthCallbackURL("//attacker.example/path"), "/");
  assert.equal(normalizeAuthCallbackURL("/\\attacker.example"), "/");
  assert.equal(normalizeAuthCallbackURL("javascript:alert(1)"), "/");
  assert.equal(normalizeAuthCallbackURL(undefined), "/");
});


test("password recovery uses one-hour tokens and revokes all active sessions", () => {
  assert.deepEqual(passwordResetConfiguration, {
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
  });
});

test("password reset request validates email length", () => {
  assert.equal(validatePasswordResetRequestInput(" person@example.com "), null);
  assert.match(validatePasswordResetRequestInput(" ") ?? "", /email/i);
  assert.match(validatePasswordResetRequestInput("a".repeat(255)) ?? "", /email/i);
});

test("password reset enforces the existing 12-to-128 character policy and confirmation", () => {
  assert.equal(
    validatePasswordResetInput({
      newPassword: "correct-horse-battery",
      confirmPassword: "correct-horse-battery",
    }),
    null,
  );
  assert.match(
    validatePasswordResetInput({ newPassword: "short", confirmPassword: "short" }) ?? "",
    /password between/i,
  );
  assert.match(
    validatePasswordResetInput({
      newPassword: "p".repeat(129),
      confirmPassword: "p".repeat(129),
    }) ?? "",
    /password between/i,
  );
  assert.match(
    validatePasswordResetInput({
      newPassword: "correct-horse-battery",
      confirmPassword: "different-password",
    }) ?? "",
    /do not match/i,
  );
});


test("cancel-only custom roles retain list and cancel capability without email disclosure", () => {
  assert.deepEqual(
    resolveOrganizationInvitationPermissions({ canCreate: true, canCancel: false }),
    { canCreate: true, canList: true, canCancel: false },
  );
  assert.deepEqual(
    resolveOrganizationInvitationPermissions({ canCreate: true, canCancel: true }),
    { canCreate: true, canList: true, canCancel: true },
  );
  assert.deepEqual(
    resolveOrganizationInvitationPermissions({ canCreate: false, canCancel: true }),
    { canCreate: false, canList: true, canCancel: true },
  );
  assert.deepEqual(
    resolveOrganizationInvitationPermissions({ canCreate: false, canCancel: false }),
    { canCreate: false, canList: false, canCancel: false },
  );
});

test("the Better Auth adapter forwards headers, organization scope and exact permission", async () => {
  const headers = new Headers({ cookie: "session=fixture" });
  const calls = [];
  const checkPermission = createBetterAuthInvitationPermissionChecker({
    hasPermission: async (input) => {
      calls.push(input);
      return { success: input.body.permissions.invitation[0] === "create" };
    },
  });

  assert.equal(await checkPermission(headers, "org-a", "create"), true);
  assert.equal(await checkPermission(headers, "org-b", "cancel"), false);
  for (const malformedResult of [undefined, null, {}, { success: 1 }, { success: "true" }]) {
    const failClosedChecker = createBetterAuthInvitationPermissionChecker({
      hasPermission: async () => malformedResult,
    });
    assert.equal(await failClosedChecker(headers, "org-a", "create"), false);
  }
  assert.equal(calls[0].headers, headers);
  assert.deepEqual(calls[0].body, {
    organizationId: "org-a",
    permissions: { invitation: ["create"] },
  });
  assert.deepEqual(calls[1].body, {
    organizationId: "org-b",
    permissions: { invitation: ["cancel"] },
  });
});

test("the SQL builder selects the email column only for create-capable managers", () => {
  assert.equal(
    buildPendingOrganizationInvitationQuery(true),
    `SELECT "id", "email", "role", "expiresAt"
     FROM auth.invitation
     WHERE "organizationId" = $1 AND "status" = 'pending'
     ORDER BY "createdAt" DESC, "id" DESC
     LIMIT 101`,
  );
  assert.equal(
    buildPendingOrganizationInvitationQuery(false),
    `SELECT "id", NULL::text AS "email", "role", "expiresAt"
     FROM auth.invitation
     WHERE "organizationId" = $1 AND "status" = 'pending'
     ORDER BY "createdAt" DESC, "id" DESC
     LIMIT 101`,
  );
});

test("the invitation manager separates permissions from redacted and email-bearing data reads", async () => {
  const invitationRows = [{
    id: "invitation-1",
    email: "invitee@example.test",
    role: "member",
    expiresAt: new Date("2026-12-20T00:00:00.000Z"),
  }];

  async function createService({ organizationIdAllowed = "org-a", permissions, permissionError, queryError }) {
    const calls = [];
    const service = createPendingOrganizationInvitationManagerService({
      hasPermission: async (_headers, requestedOrganizationId, permission) => {
        calls.push(["permission", requestedOrganizationId, permission]);
        if (permissionError) throw permissionError;
        return requestedOrganizationId === organizationIdAllowed && permissions[permission] === true;
      },
      query: async (requestedOrganizationId, { includeEmail }) => {
        calls.push(["query", requestedOrganizationId, includeEmail]);
        if (queryError) throw queryError;
        return invitationRows.map((row) => ({
          ...row,
          email: includeEmail ? row.email : null,
        }));
      },
    });
    return { service, calls };
  }

  const headers = new Headers({ cookie: "session=fixture" });
  const owner = await createService({ permissions: { create: true, cancel: true } });
  assert.deepEqual(await owner.service.getPermissions(headers, "org-a"), {
    canCreate: true, canList: true, canCancel: true,
  });
  assert.equal(owner.calls.some((call) => call[0] === "query"), false);
  const ownerData = await owner.service.getData(headers, "org-a");
  assert.deepEqual(ownerData, {
    canCreate: true, canList: true, canCancel: true, invitations: invitationRows,
  });
  assert.deepEqual(owner.calls.filter((call) => call[0] === "query"), [
    ["query", "org-a", true],
  ]);

  const createOnly = await createService({ permissions: { create: true, cancel: false } });
  const createOnlyData = await createOnly.service.getData(headers, "org-a");
  assert.equal(createOnlyData.canCreate, true);
  assert.equal(createOnlyData.canCancel, false);
  assert.equal(createOnlyData.invitations[0].email, "invitee@example.test");

  const cancelOnly = await createService({ permissions: { create: false, cancel: true } });
  const cancelOnlyData = await cancelOnly.service.getData(headers, "org-a");
  assert.deepEqual(cancelOnlyData, {
    canCreate: false,
    canList: true,
    canCancel: true,
    invitations: [{ ...invitationRows[0], email: null }],
  });
  assert.deepEqual(cancelOnly.calls.filter((call) => call[0] === "query"), [
    ["query", "org-a", false],
  ]);

  const member = await createService({ permissions: { create: false, cancel: false } });
  assert.deepEqual(await member.service.getData(headers, "org-a"), {
    canCreate: false, canList: false, canCancel: false, invitations: [],
  });
  assert.equal(member.calls.some((call) => call[0] === "query"), false);

  const crossOrganization = await createService({
    organizationIdAllowed: "org-a",
    permissions: { create: true, cancel: true },
  });
  assert.deepEqual(await crossOrganization.service.getData(headers, "org-b"), {
    canCreate: false, canList: false, canCancel: false, invitations: [],
  });
  assert.equal(crossOrganization.calls.some((call) => call[0] === "query"), false);

  const permissionFailure = await createService({
    permissions: { create: true, cancel: true },
    permissionError: new Error("permission service unavailable"),
  });
  await assert.rejects(permissionFailure.service.getData(headers, "org-a"), /permission service unavailable/);
  assert.equal(permissionFailure.calls.some((call) => call[0] === "query"), false);

  const queryFailure = await createService({
    permissions: { create: true, cancel: false },
    queryError: new Error("invitation query unavailable"),
  });
  await assert.rejects(queryFailure.service.getData(headers, "org-a"), /invitation query unavailable/);

  const invalidOrganization = await createService({ permissions: { create: true, cancel: true } });
  assert.deepEqual(await invalidOrganization.service.getData(headers, ""), {
    canCreate: false, canList: false, canCancel: false, invitations: [],
  });
  assert.equal(invalidOrganization.calls.length, 0);
});
test("bounds invitation reads behind the server-side permission service", () => {
  assert.ok(organizationsPageSource.includes("getPendingOrganizationInvitationManagerData"));
  assert.ok(!organizationsPageSource.includes("listPendingOrganizationInvitations"));
  assert.ok(!organizationsPageSource.includes("auth.api.hasPermission"));
  assert.ok(authConfigSource.includes("createPendingOrganizationInvitationManagerService"));
  assert.ok(authConfigSource.includes("getPendingOrganizationInvitationManagerData"));
  assert.ok(authConfigSource.includes("buildPendingOrganizationInvitationQuery(includeEmail)"));
  assert.ok(invitationManagerServiceSource.includes("export function buildPendingOrganizationInvitationQuery(includeEmail)"));
  assert.ok(authConfigSource.includes("queryPendingOrganizationInvitations"));
  assert.ok(authConfigSource.includes("query: queryPendingOrganizationInvitations"));
  assert.ok(authConfigSource.includes("createBetterAuthInvitationPermissionChecker"));
  assert.ok(invitationManagerServiceSource.includes("permissions: { invitation: [permission] }"));
  assert.ok(!authConfigSource.includes('NULL::text AS "email"'));
  assert.ok(!authConfigSource.includes("export async function queryPendingOrganizationInvitations"));
  assert.ok(!authConfigSource.includes("export async function listPendingOrganizationInvitations"));
  assert.ok(!authExportSource.includes("queryPendingOrganizationInvitations"));
  assert.ok(!authExportSource.includes("listPendingOrganizationInvitations"));
  assert.ok(authExportSource.includes("getPendingOrganizationInvitationPermissions"));
  assert.ok(organizationsPageSource.includes("hasMorePendingInvitations = invitationManagerData.invitations.length > 100"));
  assert.ok(organizationsPageSource.includes("expired: !invalidExpiry && expiry.getTime() <= Date.now()"));
  assert.ok(organizationsPageSource.includes('console.warn("Organization invitation permission or listing check failed.")'));
  assert.ok(organizationsPageSource.includes("canListInvitations ?"));
  assert.ok(organizationsPageSource.includes("canCancel={canCancelInvitations}"));
  assert.ok(organizationsPageSource.includes("canResend={canCreateInvitations && organizationInvitationResendEnabled}"));
  assert.ok(organizationsPageSource.includes("email: string | null;"));
  assert.ok(invitationManagerSource.includes('invitation.email ?? "Recipient details hidden"'));
  assert.ok(organizationsPageSource.includes("hasMore={hasMorePendingInvitations}"));
  assert.ok(organizationsPageSource.includes("key={activeOrganizationId}"));
  assert.ok(invitationManagerSource.includes("authClient.organization.cancelInvitation"));
  assert.ok(invitationManagerSource.includes("Confirm cancellation"));
  assert.ok(invitationManagerSource.includes("locallyCancelledInvitationIds.current.add"));
  assert.ok(invitationManagerSource.includes('timeZone: "UTC"'));
  assert.ok(invitationManagerSource.includes("expiryFormatter.format"));
  assert.ok(invitationManagerSource.includes("Showing the newest 100 pending invitations"));
  assert.ok(invitationManagerSource.includes("You can view invitations, but your organization permissions do not allow cancellation"));
  assert.ok(invitationManagerSource.includes("invitation.expired"));
  assert.ok(invitationManagerSource.includes('invitation.email ?? "hidden recipient"'));
  assert.ok(invitationManagerSource.includes('fetch("/api/organizations/invitations/resend"'));
  assert.ok(invitationManagerSource.includes("canResend && !invitation.expired"));
  const cancelStart = invitationManagerSource.indexOf("async function cancelInvitation");
  const resendStart = invitationManagerSource.indexOf("async function resendInvitation");
  assert.ok(cancelStart >= 0 && resendStart > cancelStart);
  assert.match(invitationManagerSource, /abortInvitationResendOnUnmount\(activeResendControllerRef\)/);
  assert.match(invitationManagerSource, /mountedRef\.current = false/);
  assert.match(invitationManagerSource, /if \(!mountedRef\.current\) return/);
  assert.match(invitationManagerStateSource, /function mergePendingOrganizationInvitations/);
  assert.match(invitationManagerStateSource, /function tryAcquireInvitationMutation/);
  assert.match(invitationManagerStateSource, /function releaseInvitationMutation/);
  assert.match(invitationManagerStateSource, /function abortInvitationResendOnUnmount/);
  assert.match(invitationManagerSource, /mergePendingOrganizationInvitations\(/);
  assert.match(invitationManagerSource, /if \(!mountedRef\.current \|\| controller\.signal\.aborted\)/);
  const cancelMutationLock = invitationManagerSource.indexOf(
    "tryAcquireInvitationMutation(activeInvitationMutationRef)",
    cancelStart,
  );
  const cancelRequest = invitationManagerSource.indexOf(
    "authClient.organization.cancelInvitation",
    cancelStart,
  );
  const resendMutationLock = invitationManagerSource.indexOf(
    "tryAcquireInvitationMutation(activeInvitationMutationRef)",
    resendStart,
  );
  const resendRequest = invitationManagerSource.indexOf(
    'fetch("/api/organizations/invitations/resend"',
    resendStart,
  );
  assert.ok(cancelMutationLock >= 0 && cancelMutationLock < cancelRequest);
  assert.ok(resendMutationLock >= 0 && resendMutationLock < resendRequest);
  assert.match(invitationManagerSource, /releaseInvitationMutation\(activeInvitationMutationRef\)/);

  assert.match(invitationManagerSource, /controller\.signal\.aborted/);
  assert.match(invitationManagerSource, /controller\.signal\.reason !== "unmounted"/);
  assert.match(invitationManagerSource, /controller\.abort\("timeout"\)/);
  assert.ok(
    invitationManagerSource.indexOf("response.json()") <
      invitationManagerSource.indexOf("clearTimeout(timeoutId)"),
    "The resend deadline must remain active while parsing the response body",
  );
});


test("runs resend preflight before reading request bodies or calling the resend service", () => {
  const postStart = invitationResendRouteSource.indexOf("export async function POST");
  const preflightCall = invitationResendRouteSource.indexOf(
    "evaluateOrganizationInvitationResendPreflight({",
    postStart,
  );
  const bodyRead = invitationResendRouteSource.indexOf(
    "readBoundedJson(request)",
    postStart,
  );
  const serviceCall = invitationResendRouteSource.indexOf(
    "resendPendingOrganizationInvitation(",
    postStart,
  );

  assert.ok(postStart >= 0);
  assert.ok(preflightCall > postStart);
  assert.ok(bodyRead > preflightCall);
  assert.ok(serviceCall > bodyRead);
  assert.ok(invitationResendRouteSource.includes("organizationInvitationResendIngressToken"));
  assert.ok(invitationResendRouteSource.includes("enabled: organizationInvitationResendEnabled"));
  assert.ok(
    invitationResendRouteSource.includes('request.headers.get("x-organization-invitation-resend-ingress")'),
  );
  assert.ok(
    invitationResendRouteSource.includes('expectedOrigin: organizationInvitationResendPublicOrigin'),
  );
  assert.ok(
    invitationResendRouteSource.includes("contentType: request.headers.get"),
  );
  assert.match(invitationResendRouteSource, /status: 429/);
  assert.match(invitationResendRouteSource, /"Retry-After"/);
  assert.match(invitationResendRouteSource, /void reader\.cancel\(\)\.catch/);
  assert.doesNotMatch(invitationResendRouteSource, /await reader\.cancel\(\)/);
});
