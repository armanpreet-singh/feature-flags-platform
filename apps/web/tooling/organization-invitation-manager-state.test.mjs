import assert from "node:assert/strict";
import test from "node:test";

import {
  abortInvitationResendOnUnmount,
  mergePendingOrganizationInvitations,
  releaseInvitationMutation,
  tryAcquireInvitationMutation,
} from "../lib/organization-invitation-manager-state.mjs";

const oldExpiry = "2026-12-10T12:00:00.000Z";
const newExpiry = "2026-12-17T12:00:00.000Z";

function invitation(id, expiresAt = oldExpiry) {
  return {
    id,
    email: id + "@example.test",
    role: "member",
    expiresAt,
    expired: false,
  };
}

test("keeps a locally confirmed resend expiry when stale server props refresh", () => {
  const localExpiry = new Map([["invite-1", newExpiry]]);
  const result = mergePendingOrganizationInvitations({
    initialInvitations: [invitation("invite-1", oldExpiry)],
    locallyCancelledInvitationIds: new Set(),
    locallyResentInvitationExpiries: localExpiry,
    hasMore: false,
    now: Date.parse("2026-12-09T12:00:00.000Z"),
  });

  assert.equal(result.invitations.length, 1);
  assert.equal(result.invitations[0].expiresAt, newExpiry);
  assert.equal(result.invitations[0].expired, false);
  assert.equal(localExpiry.has("invite-1"), true, "the input map must not be mutated");
  assert.equal(result.locallyResentInvitationExpiries.has("invite-1"), true);
});

test("prefers a newer server expiry over a stale local resend receipt", () => {
  const staleLocalExpiry = new Map([["invite-1", oldExpiry]]);
  const serverInvitation = { ...invitation("invite-1", newExpiry), expired: true };
  const result = mergePendingOrganizationInvitations({
    initialInvitations: [serverInvitation],
    locallyCancelledInvitationIds: new Set(),
    locallyResentInvitationExpiries: staleLocalExpiry,
    hasMore: false,
    now: Date.parse("2026-12-09T12:00:00.000Z"),
  });

  assert.equal(result.invitations[0].expiresAt, newExpiry);
  assert.equal(result.invitations[0].expired, true, "the server's expiry state remains authoritative");
  assert.equal(staleLocalExpiry.get("invite-1"), oldExpiry, "the input map must not be mutated");
  assert.equal(result.locallyResentInvitationExpiries.has("invite-1"), false);
});

test("retains a local resend receipt while a refreshed invitation page is partial", () => {
  const localExpiry = new Map([["invite-outside-page", newExpiry]]);
  const result = mergePendingOrganizationInvitations({
    initialInvitations: [invitation("invite-on-page")],
    locallyCancelledInvitationIds: new Set(),
    locallyResentInvitationExpiries: localExpiry,
    hasMore: true,
    now: Date.parse("2026-12-09T12:00:00.000Z"),
  });

  assert.equal(result.invitations.length, 1);
  assert.equal(localExpiry.get("invite-outside-page"), newExpiry);
  assert.equal(result.locallyResentInvitationExpiries.get("invite-outside-page"), newExpiry);
});

test("prunes a missing local resend receipt only after a complete invitation refresh", () => {
  const localExpiry = new Map([["invite-missing", newExpiry]]);
  const result = mergePendingOrganizationInvitations({
    initialInvitations: [invitation("invite-on-page")],
    locallyCancelledInvitationIds: new Set(),
    locallyResentInvitationExpiries: localExpiry,
    hasMore: false,
    now: Date.parse("2026-12-09T12:00:00.000Z"),
  });

  assert.equal(localExpiry.has("invite-missing"), true, "the input map must remain unchanged");
  assert.equal(result.locallyResentInvitationExpiries.has("invite-missing"), false);
});

test("does not resurrect a locally canceled invitation from stale props", () => {
  const result = mergePendingOrganizationInvitations({
    initialInvitations: [invitation("invite-canceled")],
    locallyCancelledInvitationIds: new Set(["invite-canceled"]),
    locallyResentInvitationExpiries: new Map(),
    hasMore: false,
  });

  assert.deepEqual(result.invitations, []);
});

test("prunes a local resend receipt after its expiry passes", () => {
  const localExpiry = new Map([["invite-expired", "2026-12-08T12:00:00.000Z"]]);
  const result = mergePendingOrganizationInvitations({
    initialInvitations: [invitation("invite-expired")],
    locallyCancelledInvitationIds: new Set(),
    locallyResentInvitationExpiries: localExpiry,
    hasMore: false,
    now: Date.parse("2026-12-09T12:00:00.000Z"),
  });

  assert.equal(localExpiry.has("invite-expired"), true, "the input map must remain unchanged");
  assert.equal(result.locallyResentInvitationExpiries.has("invite-expired"), false);
});

test("prunes an invalid local expiry receipt instead of overriding a valid server expiry", () => {
  const invalidExpiry = "not-a-date";
  const localExpiry = new Map([["invite-invalid", invalidExpiry]]);
  const result = mergePendingOrganizationInvitations({
    initialInvitations: [invitation("invite-invalid", newExpiry)],
    locallyCancelledInvitationIds: new Set(),
    locallyResentInvitationExpiries: localExpiry,
    hasMore: false,
    now: Date.parse("2026-12-09T12:00:00.000Z"),
  });

  assert.equal(result.invitations[0].expiresAt, newExpiry);
  assert.equal(localExpiry.get("invite-invalid"), invalidExpiry, "the input map must remain unchanged");
  assert.equal(result.locallyResentInvitationExpiries.has("invite-invalid"), false);
});

test("uses one synchronous lock to prevent concurrent cancel/resend mutations", () => {
  const mutationRef = { current: false };

  assert.equal(tryAcquireInvitationMutation(mutationRef), true);
  assert.equal(tryAcquireInvitationMutation(mutationRef), false);

  releaseInvitationMutation(mutationRef);
  assert.equal(tryAcquireInvitationMutation(mutationRef), true);
});

test("aborts an active resend request and clears its controller on unmount", () => {
  const controller = new AbortController();
  const controllerRef = { current: controller };

  abortInvitationResendOnUnmount(controllerRef);

  assert.equal(controller.signal.aborted, true);
  assert.equal(controller.signal.reason, "unmounted");
  assert.equal(controllerRef.current, null);
});
