import assert from "node:assert/strict";
import test from "node:test";

import {
  evaluateOrganizationInvitationResendPreflight,
} from "../lib/organization-invitation-resend-preflight.mjs";

const secret = "8f3a1c6e9b2d4f70a5c8e1f304769b2d6c0f8a3e1d5b9c72e4a7d1f8053b6c92";
const valid = {
  enabled: true,
  ingressRequired: true,
  expectedIngressToken: secret,
  suppliedIngressToken: secret,
  expectedOrigin: "https://web.example.test",
  requestUrl: "https://web.example.test/api/organizations/invitations/resend",
  originHeader: "https://web.example.test",
  contentType: "application/json",
};

test("disabled mode returns 503 before ingress, origin, or content-type checks", () => {
  assert.deepEqual(
    evaluateOrganizationInvitationResendPreflight({
      ...valid,
      enabled: false,
      suppliedIngressToken: null,
      expectedOrigin: null,
      requestUrl: "not a URL",
      contentType: "text/plain",
    }),
    { allowed: false, kind: "disabled", status: 503 },
  );
});

test("real Resend mode rejects missing and incorrect ingress tokens", () => {
  assert.deepEqual(
    evaluateOrganizationInvitationResendPreflight({
      ...valid,
      suppliedIngressToken: null,
    }),
    { allowed: false, kind: "ingress", status: 403 },
  );
  assert.deepEqual(
    evaluateOrganizationInvitationResendPreflight({
      ...valid,
      suppliedIngressToken: "f".repeat(64),
    }),
    { allowed: false, kind: "ingress", status: 403 },
  );
});

test("normalizes equivalent configured origins before comparing the request host", () => {
  assert.deepEqual(
    evaluateOrganizationInvitationResendPreflight({
      ...valid,
      expectedOrigin: "https://web.example.test/",
    }),
    { allowed: true, kind: "ok", status: 200 },
  );
});

test("rejects a spoofed Origin when the actual request host differs", () => {
  assert.deepEqual(
    evaluateOrganizationInvitationResendPreflight({
      ...valid,
      requestUrl: "https://attacker.example.test/api/organizations/invitations/resend",
      originHeader: "https://web.example.test",
    }),
    { allowed: false, kind: "origin", status: 403 },
  );
  assert.deepEqual(
    evaluateOrganizationInvitationResendPreflight({
      ...valid,
      requestUrl: "not a URL",
    }),
    { allowed: false, kind: "origin", status: 403 },
  );
});

test("rejects cross-origin requests and unsupported content types", () => {
  assert.deepEqual(
    evaluateOrganizationInvitationResendPreflight({
      ...valid,
      originHeader: "https://attacker.example.test",
    }),
    { allowed: false, kind: "origin", status: 403 },
  );
  assert.deepEqual(
    evaluateOrganizationInvitationResendPreflight({
      ...valid,
      contentType: "text/plain",
    }),
    { allowed: false, kind: "content_type", status: 415 },
  );
});

test("accepts a valid trusted-ingress request and the intentionally exempt stub mode", () => {
  assert.deepEqual(
    evaluateOrganizationInvitationResendPreflight(valid),
    { allowed: true, kind: "ok", status: 200 },
  );
  assert.deepEqual(
    evaluateOrganizationInvitationResendPreflight({
      ...valid,
      ingressRequired: false,
      expectedIngressToken: undefined,
      suppliedIngressToken: null,
    }),
    { allowed: true, kind: "ok", status: 200 },
  );
});
