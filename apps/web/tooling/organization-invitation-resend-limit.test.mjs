import assert from "node:assert/strict";
import test from "node:test";

import {
  consumeOrganizationInvitationResendPreAuthSlot,
  consumeOrganizationInvitationResendRequestSlot,
  pruneOrganizationInvitationResendLimitWindows,
  consumeOrganizationInvitationResendSlot,
} from "../lib/organization-invitation-resend-limit.mjs";

const hour = 60 * 60 * 1_000;
const firstWindow = Date.UTC(2026, 11, 9, 12, 0, 0);

test("limits a single user to ten resend emails per UTC hour window", () => {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.deepEqual(
      consumeOrganizationInvitationResendSlot("owner-user-limit-test", firstWindow + attempt),
      { allowed: true, retryAfterSeconds: 0 },
    );
  }

  const denied = consumeOrganizationInvitationResendSlot("owner-user-limit-test", firstWindow + 10);
  assert.equal(denied.allowed, false);
  assert.ok(denied.retryAfterSeconds > 0);
  assert.ok(denied.retryAfterSeconds <= 3_600);
});

test("starts a new allowance at the next UTC hour boundary", () => {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    consumeOrganizationInvitationResendSlot("owner-window-rollover-test", firstWindow + attempt);
  }

  assert.deepEqual(
    consumeOrganizationInvitationResendSlot("owner-window-rollover-test", firstWindow + hour),
    { allowed: true, retryAfterSeconds: 0 },
  );
});

test("keeps the hourly resend allowance independent between users", () => {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    consumeOrganizationInvitationResendSlot("owner-one-independent-test", firstWindow + attempt);
  }

  assert.deepEqual(
    consumeOrganizationInvitationResendSlot("owner-two-independent-test", firstWindow + 11),
    { allowed: true, retryAfterSeconds: 0 },
  );
});

test("rejects invalid rate-limit identities and timestamps", () => {
  assert.equal(consumeOrganizationInvitationResendSlot("", firstWindow).allowed, false);
  assert.equal(consumeOrganizationInvitationResendSlot("owner-invalid-time-test", Number.NaN).allowed, false);
});

test("limits authenticated request probes before invitation lookup", () => {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    assert.deepEqual(
      consumeOrganizationInvitationResendRequestSlot("owner-request-probe-test", firstWindow + attempt),
      { allowed: true, retryAfterSeconds: 0 },
    );
  }
  const denied = consumeOrganizationInvitationResendRequestSlot(
    "owner-request-probe-test",
    firstWindow + 61,
  );
  assert.equal(denied.allowed, false);
  assert.ok(denied.retryAfterSeconds > 0);
});

test("rejects invalid request-quota identities and timestamps", () => {
  assert.equal(consumeOrganizationInvitationResendRequestSlot("", firstWindow).allowed, false);
  assert.equal(
    consumeOrganizationInvitationResendRequestSlot("invalid-request-clock", Number.NaN).allowed,
    false,
  );
});

test("fails closed rather than evicting active per-user quota entries", () => {
  for (let index = 0; index < 4_900; index += 1) {
    const result = consumeOrganizationInvitationResendRequestSlot(
      "capacity-user-" + index,
      firstWindow,
    );
    assert.equal(result.allowed, true);
  }
  const overflow = consumeOrganizationInvitationResendRequestSlot(
    "capacity-user-overflow",
    firstWindow,
  );
  assert.equal(overflow.allowed, false);
  const existing = consumeOrganizationInvitationResendRequestSlot(
    "capacity-user-0",
    firstWindow + 10,
  );
  assert.equal(existing.allowed, true);
});


test("caps pre-auth resend requests before the route resolves a user session", () => {
  const preAuthWindow = Date.UTC(2026, 11, 9, 12, 30, 0);
  for (let attempt = 0; attempt < 300; attempt += 1) {
    assert.deepEqual(
      consumeOrganizationInvitationResendPreAuthSlot(preAuthWindow + attempt),
      { allowed: true, retryAfterSeconds: 0 },
    );
  }
  const denied = consumeOrganizationInvitationResendPreAuthSlot(preAuthWindow + 301);
  assert.equal(denied.allowed, false);
  assert.ok(denied.retryAfterSeconds > 0);
  assert.ok(denied.retryAfterSeconds <= 60);
  assert.deepEqual(
    consumeOrganizationInvitationResendPreAuthSlot(preAuthWindow + 60_000),
    { allowed: true, retryAfterSeconds: 0 },
  );
});


test("prunes expired authenticated quota buckets before new invitations are locked", () => {
  const nextWindow = firstWindow + hour;
  pruneOrganizationInvitationResendLimitWindows(nextWindow);
  assert.deepEqual(
    consumeOrganizationInvitationResendRequestSlot("capacity-user-after-prune", nextWindow),
    { allowed: true, retryAfterSeconds: 0 },
  );
});
