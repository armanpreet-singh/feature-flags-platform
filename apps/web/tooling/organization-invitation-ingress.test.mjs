import assert from "node:assert/strict";
import test from "node:test";

import {
  hasTrustedInvitationResendIngressToken,
} from "../lib/organization-invitation-ingress.mjs";

const ingressSecret = "trusted-ingress-test-secret-with-32-bytes";

test("accepts only an exact trusted ingress token", () => {
  assert.equal(
    hasTrustedInvitationResendIngressToken(ingressSecret, ingressSecret),
    true,
  );
  assert.equal(
    hasTrustedInvitationResendIngressToken(ingressSecret, "wrong-ingress-secret"),
    false,
  );
  assert.equal(hasTrustedInvitationResendIngressToken(ingressSecret, null), false);
  assert.equal(hasTrustedInvitationResendIngressToken(undefined, ingressSecret), false);
});

test("rejects short or whitespace-padded configured ingress secrets", () => {
  assert.equal(hasTrustedInvitationResendIngressToken("short-secret", "short-secret"), false);
  assert.equal(
    hasTrustedInvitationResendIngressToken(" " + ingressSecret, " " + ingressSecret),
    false,
  );
});
