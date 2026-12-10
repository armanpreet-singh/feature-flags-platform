import assert from "node:assert/strict";
import test from "node:test";

import {
  hasTrustedInvitationResendIngressToken,
  isOrganizationInvitationResendIngressAuthorized,
  isValidTrustedInvitationResendIngressToken,
} from "../lib/organization-invitation-ingress.mjs";

const ingressSecret = "8f3a1c6e9b2d4f70a5c8e1f304769b2d6c0f8a3e1d5b9c72e4a7d1f8053b6c92";

test("accepts only an exact trusted ingress token", () => {
  assert.equal(
    hasTrustedInvitationResendIngressToken(ingressSecret, ingressSecret),
    true,
  );
  assert.equal(
    hasTrustedInvitationResendIngressToken(ingressSecret.toUpperCase(), ingressSecret),
    true,
    "Hexadecimal ingress tokens are compared independent of letter case",
  );
  assert.equal(
    hasTrustedInvitationResendIngressToken(ingressSecret, "wrong-ingress-secret"),
    false,
  );
  assert.equal(hasTrustedInvitationResendIngressToken(ingressSecret, null), false);
  assert.equal(hasTrustedInvitationResendIngressToken(undefined, ingressSecret), false);
});

test("requires the hexadecimal representation of 32 random ingress-secret bytes", () => {
  assert.equal(isValidTrustedInvitationResendIngressToken(ingressSecret), true);
  assert.equal(isValidTrustedInvitationResendIngressToken("short-secret"), false);
  assert.equal(isValidTrustedInvitationResendIngressToken("g".repeat(64)), false);
  assert.equal(isValidTrustedInvitationResendIngressToken("0".repeat(64)), false);
  assert.equal(isValidTrustedInvitationResendIngressToken("f".repeat(64)), false);
  assert.equal(
    isValidTrustedInvitationResendIngressToken("ab".repeat(32)),
    false,
    "A 64-hex token with very low character diversity must be rejected",
  );
  assert.equal(
    isValidTrustedInvitationResendIngressToken("0123456789abcdef".repeat(4)),
    false,
  );
  assert.equal(
    isValidTrustedInvitationResendIngressToken("fedcba9876543210".repeat(4)),
    false,
  );
  assert.equal(
    isValidTrustedInvitationResendIngressToken(" " + ingressSecret),
    false,
  );
  assert.equal(
    hasTrustedInvitationResendIngressToken(" " + ingressSecret, " " + ingressSecret),
    false,
  );
});


test("enforces trusted ingress proof for real resend but bypasses it for stub delivery", () => {
  assert.equal(
    isOrganizationInvitationResendIngressAuthorized({
      required: true,
      expectedToken: ingressSecret,
      suppliedToken: null,
    }),
    false,
  );
  assert.equal(
    isOrganizationInvitationResendIngressAuthorized({
      required: true,
      expectedToken: ingressSecret,
      suppliedToken: "wrong-token",
    }),
    false,
  );
  assert.equal(
    isOrganizationInvitationResendIngressAuthorized({
      required: true,
      expectedToken: ingressSecret,
      suppliedToken: ingressSecret,
    }),
    true,
  );
  assert.equal(
    isOrganizationInvitationResendIngressAuthorized({
      required: false,
      expectedToken: undefined,
      suppliedToken: null,
    }),
    true,
    "CI/local stub mode intentionally bypasses the real-provider ingress proof",
  );
});
