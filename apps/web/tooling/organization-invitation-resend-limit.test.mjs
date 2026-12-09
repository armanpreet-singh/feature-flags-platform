import assert from "node:assert/strict";
import test from "node:test";

import {
  consumeOrganizationInvitationResendRequestSlot,
  pruneOrganizationInvitationResendLimitWindows,
  consumeOrganizationInvitationResendSlot,
  createOrganizationInvitationResendLimiters,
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
  const limiters = createOrganizationInvitationResendLimiters();
  for (let index = 0; index < 5_000; index += 1) {
    const result = limiters.consumeRequestSlot(
      "capacity-user-" + index,
      firstWindow,
    );
    assert.equal(result.allowed, true);
  }
  const overflow = limiters.consumeRequestSlot(
    "capacity-user-overflow",
    firstWindow,
  );
  assert.equal(overflow.allowed, false);
  const existing = limiters.consumeRequestSlot(
    "capacity-user-0",
    firstWindow + 10,
  );
  assert.equal(existing.allowed, true);
});


test("prunes expired quota buckets at capacity before new invitations are locked", () => {
  const limiters = createOrganizationInvitationResendLimiters();
  for (let index = 0; index < 5_000; index += 1) {
    assert.equal(
      limiters.consumeRequestSlot("prune-user-" + index, firstWindow).allowed,
      true,
    );
  }

  const nextWindow = firstWindow + hour;
  limiters.prune(nextWindow);
  assert.deepEqual(
    limiters.consumeRequestSlot("capacity-user-after-prune", nextWindow),
    { allowed: true, retryAfterSeconds: 0 },
  );
});


test("prunes prior fixed-window entries immediately after rollover", () => {
  const limiters = createOrganizationInvitationResendLimiters();
  const previousWindowNearEnd = firstWindow + hour - 10;

  for (let index = 0; index < 5_000; index += 1) {
    assert.equal(
      limiters.consumeRequestSlot("late-window-user-" + index, previousWindowNearEnd).allowed,
      true,
    );
  }

  const afterBoundary = firstWindow + hour + 10;
  limiters.prune(afterBoundary);
  assert.deepEqual(
    limiters.consumeRequestSlot("post-rollover-user", afterBoundary),
    { allowed: true, retryAfterSeconds: 0 },
  );
});
