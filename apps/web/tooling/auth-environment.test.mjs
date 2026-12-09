import assert from "node:assert/strict";
import test from "node:test";

import {
  isOrganizationInvitationResendRouteEnabled,
  loadBetterAuthEnvironment,
} from "../lib/auth-environment.ts";

const validEnvironment = {
  BETTER_AUTH_SECRET: "local-test-secret-with-at-least-32-characters",
  BETTER_AUTH_URL: "http://127.0.0.1:3000",
  AUTH_DATABASE_URL: "postgresql://feature_flags:local-password@localhost:5432/feature_flags",
  AUTH_JWT_AUDIENCE: "feature-flags-api",
};

test("accepts a valid local Better Auth configuration", () => {
  const config = loadBetterAuthEnvironment(validEnvironment);

  assert.equal(config.baseUrl, "http://127.0.0.1:3000");
  assert.equal(config.jwtAudience, "feature-flags-api");
  assert.equal(config.databaseUrl, validEnvironment.AUTH_DATABASE_URL);
});

test("normalizes a trailing slash to the canonical trusted origin", () => {
  const config = loadBetterAuthEnvironment({
    ...validEnvironment,
    BETTER_AUTH_URL: "http://127.0.0.1:3000/",
  });
  assert.equal(config.baseUrl, "http://127.0.0.1:3000");
});

test("requires all provider configuration and never echoes values", () => {
  assert.throws(
    () =>
      loadBetterAuthEnvironment({
        BETTER_AUTH_SECRET: "too-short",
      }),
    (error) => {
      assert.match(error.message, /BETTER_AUTH_SECRET/);
      assert.match(error.message, /BETTER_AUTH_URL/);
      assert.match(error.message, /AUTH_DATABASE_URL/);
      assert.match(error.message, /AUTH_JWT_AUDIENCE/);
      assert.equal(
        error.message.includes("too-short"),
        false,
      );
      return true;
    },
  );
});

test("rejects a secret shorter than 32 characters", () => {
  assert.throws(
    () =>
      loadBetterAuthEnvironment({
        ...validEnvironment,
        BETTER_AUTH_SECRET: "too-short",
      }),
    /BETTER_AUTH_SECRET/,
  );
});

test("requires HTTPS for production auth origins", () => {
  assert.throws(
    () =>
      loadBetterAuthEnvironment({
        ...validEnvironment,
        NODE_ENV: "production",
      }),
    /BETTER_AUTH_URL/,
  );

  assert.equal(
    loadBetterAuthEnvironment({
      ...validEnvironment,
      BETTER_AUTH_URL: "https://auth.example.com",
      NODE_ENV: "production",
    }).baseUrl,
    "https://auth.example.com",
  );
});

test("rejects non-PostgreSQL database URLs", () => {
  assert.throws(
    () =>
      loadBetterAuthEnvironment({
        ...validEnvironment,
        AUTH_DATABASE_URL: "mysql://user:password@localhost/database",
      }),
    /AUTH_DATABASE_URL/,
  );
});


test("defaults invitation delivery to disabled when no mail provider is configured", () => {
  const config = loadBetterAuthEnvironment(validEnvironment);
  assert.equal(config.invitationEmailMode, "disabled");
  assert.equal(config.resendApiKey, undefined);
  assert.equal(config.resendFromEmail, undefined);
});

test("accepts Resend delivery with a complete server-side configuration", () => {
  const config = loadBetterAuthEnvironment({
    ...validEnvironment,
    RESEND_API_KEY: "re_ci-only-secret",
    RESEND_FROM_EMAIL: "Feature Flags <invites@example.test>",
  });

  assert.equal(config.invitationEmailMode, "resend");
  assert.equal(config.resendApiKey, "re_ci-only-secret");
  assert.equal(config.resendFromEmail, "Feature Flags <invites@example.test>");
});

test("keeps initial Resend delivery configured while the invitation resend route stays gated", () => {
  const productionResend = {
    ...validEnvironment,
    BETTER_AUTH_URL: "https://auth.example.test",
    NODE_ENV: "production",
    ORGANIZATION_INVITATION_EMAIL_MODE: "resend",
    RESEND_API_KEY: "re_ci-only-secret",
    RESEND_FROM_EMAIL: "Feature Flags <invites@example.test>",
  };

  const unconfirmed = loadBetterAuthEnvironment(productionResend);
  assert.equal(unconfirmed.invitationEmailMode, "resend");
  assert.equal(unconfirmed.invitationResendSingleInstanceConfirmed, false);
  assert.equal(unconfirmed.invitationResendIngressRateLimitConfirmed, false);

  const confirmed = loadBetterAuthEnvironment({
    ...productionResend,
    ORGANIZATION_INVITATION_RESEND_SINGLE_INSTANCE_CONFIRMED: "true",
    ORGANIZATION_INVITATION_RESEND_PREAUTH_RATE_LIMIT_CONFIRMED: "true",
    ORGANIZATION_INVITATION_RESEND_LIFETIME_POLICY_CONFIRMED: "true",
  });
  assert.equal(confirmed.invitationResendSingleInstanceConfirmed, true);
  assert.equal(confirmed.invitationResendIngressRateLimitConfirmed, true);
  assert.equal(confirmed.invitationResendLifetimePolicyConfirmed, true);
  assert.equal(confirmed.invitationEmailMode, "resend");
});


test("rejects partial Resend configuration without echoing secret values", () => {
  assert.throws(
    () => loadBetterAuthEnvironment({
      ...validEnvironment,
      RESEND_API_KEY: "do-not-echo-this-key",
    }),
    (error) => {
      assert.match(error.message, /RESEND_FROM_EMAIL/);
      assert.equal(error.message.includes("do-not-echo-this-key"), false);
      return true;
    },
  );
});

test("rejects an invalid Resend sender address", () => {
  assert.throws(
    () => loadBetterAuthEnvironment({
      ...validEnvironment,
      RESEND_API_KEY: "re_ci-only-secret",
      RESEND_FROM_EMAIL: "not-an-email",
    }),
    /RESEND_FROM_EMAIL/,
  );
});

test("permits stub delivery in development and explicitly confirmed GitHub Actions CI only", () => {
  assert.equal(
    loadBetterAuthEnvironment({
      ...validEnvironment,
      NODE_ENV: "development",
      FEATURE_FLAGS_WEB_START_WRAPPER_CONFIRMED: "true",
      ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
    }).invitationEmailMode,
    "stub",
  );
  const loopbackStub = loadBetterAuthEnvironment({
    ...validEnvironment,
    BETTER_AUTH_URL: "http://127.0.0.1:3000",
    NODE_ENV: "development",
    FEATURE_FLAGS_WEB_START_WRAPPER_CONFIRMED: "true",
    ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
  });
  assert.equal(isOrganizationInvitationResendRouteEnabled(loopbackStub), true);

  assert.throws(
    () => loadBetterAuthEnvironment({
      ...validEnvironment,
      BETTER_AUTH_URL: "https://web.example.test",
      NODE_ENV: "development",
      ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
    }),
    /ORGANIZATION_INVITATION_EMAIL_MODE/,
    "Stub email mode must be rejected for a network-facing development origin",
  );
  assert.throws(
    () => loadBetterAuthEnvironment({
      ...validEnvironment,
      NODE_ENV: "preview",
      ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
    }),
    /ORGANIZATION_INVITATION_EMAIL_MODE/,
    "Stub email mode must fail closed for unknown runtime modes",
  );
  const ipv6LoopbackStub = loadBetterAuthEnvironment({
    ...validEnvironment,
    BETTER_AUTH_URL: "http://[::1]:3000",
    NODE_ENV: "development",
    FEATURE_FLAGS_WEB_START_WRAPPER_CONFIRMED: "true",
    ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
  });
  assert.equal(
    isOrganizationInvitationResendRouteEnabled(ipv6LoopbackStub),
    true,
    "IPv6 loopback must be recognized as local stub development",
  );

  const ciStub = loadBetterAuthEnvironment({
    ...validEnvironment,
    BETTER_AUTH_URL: "https://auth.example.test",
    NODE_ENV: "production",
    CI: "true",
    GITHUB_ACTIONS: "true",
    FEATURE_FLAGS_WEB_START_WRAPPER_CONFIRMED: "true",
    GITHUB_RUN_ID: "123456",
    GITHUB_WORKFLOW: "CI",
    GITHUB_JOB: "verify",
    RUNNER_NAME: "GitHub Actions 1",
    ORGANIZATION_INVITATION_RESEND_CI_STUB_CONFIRMED: "true",
    ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
  });
  assert.equal(ciStub.invitationEmailMode, "stub");
  assert.equal(isOrganizationInvitationResendRouteEnabled(ciStub), true);

  assert.throws(
    () => loadBetterAuthEnvironment({
      ...validEnvironment,
      BETTER_AUTH_URL: "https://auth.example.test",
      NODE_ENV: "production",
      CI: "true",
      GITHUB_ACTIONS: "true",
      GITHUB_RUN_ID: "123456",
      GITHUB_WORKFLOW: "CI",
      GITHUB_JOB: "verify",
      RUNNER_NAME: "GitHub Actions 1",
      ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
    }),
    /ORGANIZATION_INVITATION_EMAIL_MODE/,
    "Production CI stub requires its explicit test-only flag",
  );
  assert.throws(
    () => loadBetterAuthEnvironment({
      ...validEnvironment,
      BETTER_AUTH_URL: "https://auth.example.test",
      NODE_ENV: "production",
      CI: "true",
      GITHUB_ACTIONS: "false",
      ORGANIZATION_INVITATION_RESEND_CI_STUB_CONFIRMED: "true",
      ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
    }),
    /ORGANIZATION_INVITATION_EMAIL_MODE/,
    "A generic CI=true host must not enable production stub delivery",
  );
});

test("rejects unknown invitation delivery modes", () => {
  assert.throws(
    () => loadBetterAuthEnvironment({
      ...validEnvironment,
      ORGANIZATION_INVITATION_EMAIL_MODE: "mailgun",
    }),
    /ORGANIZATION_INVITATION_EMAIL_MODE/,
  );
});


test("enables the resend route only in known safe runtime modes", () => {
  const productionResend = {
    ...validEnvironment,
    BETTER_AUTH_URL: "https://auth.example.test",
    NODE_ENV: "production",
    ORGANIZATION_INVITATION_EMAIL_MODE: "resend",
    RESEND_API_KEY: "re_ci-only-secret",
    RESEND_FROM_EMAIL: "Feature Flags <invites@example.test>",
    ORGANIZATION_INVITATION_RESEND_INGRESS_TOKEN: "8f3a1c6e9b2d4f70a5c8e1f304769b2d6c0f8a3e1d5b9c72e4a7d1f8053b6c92",
  };
  const parsed = loadBetterAuthEnvironment(productionResend);

  assert.equal(isOrganizationInvitationResendRouteEnabled(parsed), false);
  assert.equal(parsed.invitationResendLifetimePolicyConfirmed, false);
  assert.equal(
    isOrganizationInvitationResendRouteEnabled(loadBetterAuthEnvironment({
      ...productionResend,
      NODE_ENV: undefined,
    })),
    false,
  );
  assert.equal(
    isOrganizationInvitationResendRouteEnabled(loadBetterAuthEnvironment({
      ...productionResend,
      NODE_ENV: "preview",
      ORGANIZATION_INVITATION_RESEND_SINGLE_INSTANCE_CONFIRMED: "true",
      ORGANIZATION_INVITATION_RESEND_PREAUTH_RATE_LIMIT_CONFIRMED: "true",
    })),
    false,
  );
  assert.equal(
    isOrganizationInvitationResendRouteEnabled(loadBetterAuthEnvironment({
      ...productionResend,
      ORGANIZATION_INVITATION_RESEND_SINGLE_INSTANCE_CONFIRMED: "true",
      ORGANIZATION_INVITATION_RESEND_PREAUTH_RATE_LIMIT_CONFIRMED: "true",
    })),
    false,
    "Production resend must remain disabled until the lifetime policy is confirmed",
  );
  assert.equal(
    isOrganizationInvitationResendRouteEnabled(loadBetterAuthEnvironment({
      ...productionResend,
      ORGANIZATION_INVITATION_RESEND_SINGLE_INSTANCE_CONFIRMED: "true",
      ORGANIZATION_INVITATION_RESEND_PREAUTH_RATE_LIMIT_CONFIRMED: "true",
      ORGANIZATION_INVITATION_RESEND_LIFETIME_POLICY_CONFIRMED: "true",
    })),
    true,
  );
  assert.equal(
    isOrganizationInvitationResendRouteEnabled(loadBetterAuthEnvironment({
      ...validEnvironment,
      NODE_ENV: "development",
      ORGANIZATION_INVITATION_EMAIL_MODE: "resend",
      ORGANIZATION_INVITATION_RESEND_SINGLE_INSTANCE_CONFIRMED: "true",
      ORGANIZATION_INVITATION_RESEND_PREAUTH_RATE_LIMIT_CONFIRMED: "true",
      ORGANIZATION_INVITATION_RESEND_LIFETIME_POLICY_CONFIRMED: "true",
      ORGANIZATION_INVITATION_RESEND_INGRESS_TOKEN: "8f3a1c6e9b2d4f70a5c8e1f304769b2d6c0f8a3e1d5b9c72e4a7d1f8053b6c92",
      RESEND_API_KEY: "re_ci-only-secret",
      RESEND_FROM_EMAIL: "Feature Flags <invites@example.test>",
    })),
    true,
    "Development real resend requires all single-instance, ingress and lifetime confirmations plus the token",
  );
  assert.equal(
    isOrganizationInvitationResendRouteEnabled(loadBetterAuthEnvironment({
      ...validEnvironment,
      NODE_ENV: "development",
      ORGANIZATION_INVITATION_EMAIL_MODE: "resend",
      ORGANIZATION_INVITATION_RESEND_SINGLE_INSTANCE_CONFIRMED: "true",
      ORGANIZATION_INVITATION_RESEND_PREAUTH_RATE_LIMIT_CONFIRMED: "true",
      ORGANIZATION_INVITATION_RESEND_LIFETIME_POLICY_CONFIRMED: "true",
      RESEND_API_KEY: "re_ci-only-secret",
      RESEND_FROM_EMAIL: "Feature Flags <invites@example.test>",
    })),
    false,
    "Development real resend must remain disabled without the ingress secret",
  );

  const stub = loadBetterAuthEnvironment({
    ...validEnvironment,
    BETTER_AUTH_URL: "https://auth.example.test",
    NODE_ENV: "production",
    CI: "true",
    GITHUB_ACTIONS: "true",
    FEATURE_FLAGS_WEB_START_WRAPPER_CONFIRMED: "true",
    GITHUB_RUN_ID: "123456",
    GITHUB_WORKFLOW: "CI",
    GITHUB_JOB: "verify",
    RUNNER_NAME: "GitHub Actions 1",
    ORGANIZATION_INVITATION_RESEND_CI_STUB_CONFIRMED: "true",
    ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
  });
  assert.equal(isOrganizationInvitationResendRouteEnabled(stub), true);
  assert.equal(
    isOrganizationInvitationResendRouteEnabled({ ...stub, isCi: false }),
    false,
  );
  assert.equal(
    isOrganizationInvitationResendRouteEnabled({ ...stub, isGitHubActions: false }),
    false,
    "A production host with CI=true must not enable fake resend delivery",
  );
  assert.equal(
    isOrganizationInvitationResendRouteEnabled({ ...stub, isWebStartWrapperConfirmed: false }),
    false,
    "Production stub must require a validated wrapper marker",
  );
  assert.equal(
    isOrganizationInvitationResendRouteEnabled({ ...stub, isGitHubActionsRunner: false }),
    false,
    "A production CI-like host without GitHub runner metadata must not enable stub delivery",
  );
  assert.equal(
    isOrganizationInvitationResendRouteEnabled({ ...stub, isResendCiStubConfirmed: false }),
    false,
  );

  assert.throws(
    () => loadBetterAuthEnvironment({
      ...validEnvironment,
      BETTER_AUTH_URL: "https://auth.example.test",
      NODE_ENV: "production",
      CI: "false",
      ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
    }),
    /ORGANIZATION_INVITATION_EMAIL_MODE/,
  );
});
