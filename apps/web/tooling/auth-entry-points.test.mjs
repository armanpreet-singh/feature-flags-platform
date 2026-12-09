import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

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
const invitationManagerSource = await readFile(new URL("../components/organization-invitation-manager.tsx", import.meta.url), "utf8");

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


test("limits pending invitation administration to Better Auth invitation permissions", () => {
  assert.match(organizationsPageSource, /auth\.api\.hasPermission/);
  assert.match(organizationsPageSource, /organizationId: activeOrganizationId/);
  assert.match(organizationsPageSource, /permissions: \{ invitation: \["create", "cancel"\] \}/);
  assert.match(organizationsPageSource, /auth\.api\.listInvitations/);
  assert.match(organizationsPageSource, /invitation\.status === "pending"/);
  assert.match(organizationsPageSource, /\.slice\(0, 100\)/);
  assert.match(organizationsPageSource, /Number\.isNaN\(expiry\.getTime\(\)\)/);
  assert.match(organizationsPageSource, /canManageInvitations \?\s*\(/);
  assert.match(organizationsPageSource, /catch \{[\s\S]*?canManageInvitations = false/);
  assert.match(organizationsPageSource, /key=\{activeOrganizationId\}/);
  assert.match(invitationManagerSource, /authClient\.organization\.cancelInvitation/);
  assert.match(invitationManagerSource, /Confirm cancellation/);
  assert.match(invitationManagerSource, /setInvitations\(\(current\) => current\.filter/);
  assert.match(invitationManagerSource, /useEffect\(\(\) => \{[\s\S]*?setInvitations\(\[\.\.\.initialInvitations\]\)/);
  assert.match(invitationManagerSource, /toLocaleString\(\)/);
});
