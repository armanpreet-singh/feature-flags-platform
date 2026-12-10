import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import {
  createOrganizationInvitationResendStore,
  hashInvitationResendQuotaSubject,
} from "../lib/organization-invitation-resend-store.mjs";

test("quota subjects are deterministically hashed without retaining identifiers", () => {
  const subjectId = "sensitive-user-id";
  const secret = "unit-test-better-auth-secret-32chars";
  const expected = createHmac("sha256", secret)
    .update("feature-flags:organization-invitation-resend:quota-subject:v1:")
    .update(subjectId)
    .digest("hex");
  const actual = hashInvitationResendQuotaSubject(subjectId, secret);

  assert.equal(actual, expected);
  assert.equal(actual.length, 64);
  assert.equal(actual.includes(subjectId), false);
  assert.equal(hashInvitationResendQuotaSubject(subjectId, secret), actual);
});

test("shared quota store atomically increments and returns the database counter", async () => {
  const subjectId = "user-for-shared-quota";
  const statements = [];
  const pool = {
    async query(sql, parameters = []) {
      statements.push({ sql, parameters });
      if (sql.includes("INSERT INTO auth.organization_invitation_resend_quota_window")) {
        return { rows: [{ attempt_count: "7", denied_count: "0", hour_start: new Date("2026-12-10T18:00:00Z") }], rowCount: 1 };
      }
      if (sql.includes("WITH expired AS")) return { rows: [], rowCount: 0 };
      throw new Error("Unexpected SQL statement.");
    },
    async connect() {
      throw new Error("connect() is not used by consumeQuota().");
    },
  };
  const store = createOrganizationInvitationResendStore(pool, { subjectHashSecret: "unit-test-better-auth-secret-32chars" });
  const result = await store.consumeQuota(subjectId, "request", 60);

  assert.deepEqual(result, { allowed: true, count: 7, deniedCount: 0, retryAfterSeconds: 0 });
  assert.equal(statements.length, 2, "successful quota use also performs bounded retention cleanup");
  assert.deepEqual(
    statements[0].parameters,
    [hashInvitationResendQuotaSubject(subjectId), "request", 60],
  );
  assert.equal(JSON.stringify(statements[0].parameters).includes(subjectId), false);
});

test("quota rejection does not increment beyond the limit and returns a bounded retry delay", async () => {
  const subjectId = "rate-limited-user";
  let queryCount = 0;
  const pool = {
    async query(sql) {
      queryCount += 1;
      if (sql.includes("INSERT INTO auth.organization_invitation_resend_quota_window")) {
        return { rows: [{ attempt_count: "10", denied_count: "1" }], rowCount: 1 };
      }
      if (sql.includes("retryAfterSeconds")) {
        return { rows: [{ retryAfterSeconds: 237 }], rowCount: 1 };
      }
      throw new Error("Unexpected SQL statement.");
    },
    async connect() {
      throw new Error("connect() is not used by consumeQuota().");
    },
  };
  const store = createOrganizationInvitationResendStore(pool, { subjectHashSecret: "unit-test-better-auth-secret-32chars" });
  const result = await store.consumeQuota(subjectId, "provider", 10);

  assert.deepEqual(result, { allowed: false, count: 10, deniedCount: 1, retryAfterSeconds: 237 });
  assert.equal(queryCount, 2);
});

test("store validates pool, quota and lease inputs", async () => {
  assert.throws(
    () => createOrganizationInvitationResendStore({ query() {} }),
    /pg Pool/,
  );
  const pool = {
    async query() {
      return { rows: [], rowCount: 0 };
    },
    async connect() {
      throw new Error("not used");
    },
  };
  const store = createOrganizationInvitationResendStore(pool, { subjectHashSecret: "unit-test-better-auth-secret-32chars" });
  await assert.rejects(store.consumeQuota("subject", "invalid", 10), /quotaKind/);
  await assert.rejects(store.consumeQuota("subject", "request", 0), /limit/);
  await assert.rejects(store.consumeQuota("", "request", 10), /subjectId/);
  assert.throws(() => createOrganizationInvitationResendStore(pool, { subjectHashSecret: "unit-test-better-auth-secret-32chars", leaseMs: 9_999 }), /leaseMs/);
  assert.throws(() => createOrganizationInvitationResendStore(pool, { subjectHashSecret: "unit-test-better-auth-secret-32chars", maxGenerationAttempts: 0 }), /maxGenerationAttempts/);
  const storeWithoutAuthorize = createOrganizationInvitationResendStore(pool, { subjectHashSecret: "unit-test-better-auth-secret-32chars" });
  await assert.rejects(
    storeWithoutAuthorize.claimGeneration({
      organizationId: "org",
      invitationId: "invitation",
      generationAt: new Date("2026-12-10T18:00:00Z"),
      generationDigest: "a".repeat(64),
      requesterId: "user",
      nextExpiresAt: new Date("2026-12-18T18:00:00Z"),
    }),
    /authorize/,
  );
});

test("provider acceptance can record the cancellation race without resurrecting an invitation", async () => {
  const pool = {
    async query(sql, parameters) {
      assert.match(sql, /status = CASE/);
      assert.match(sql, /FROM auth\.invitation/);
      assert.match(sql, /status IN \('sending', 'cancelled'\)/);
      assert.deepEqual(parameters, ["outbox-id", "lease-token"]);
      return { rows: [{ status: "accepted_not_pending" }], rowCount: 1 };
    },
    async connect() {
      throw new Error("connect() is not used by markProviderAccepted().");
    },
  };
  const store = createOrganizationInvitationResendStore(pool, { subjectHashSecret: "unit-test-better-auth-secret-32chars" });
  assert.equal(
    await store.markProviderAccepted({ outboxId: "outbox-id", leaseToken: "lease-token" }),
    "accepted_not_pending",
  );
});


test("retryable claims use a bounded exponential backoff", async () => {
  const pool = {
    async query(sql, parameters) {
      assert.match(sql, /attempt_count = CASE/);
      assert.match(sql, /provider_quota/);
      assert.match(sql, /next_attempt_at = clock_timestamp/);
      assert.match(sql, /LEAST\(60, 5 \* power\(2,/);
      assert.deepEqual(parameters, ["outbox-id", "lease-token", "provider_error"]);
      return { rows: [{ id: "outbox-id" }], rowCount: 1 };
    },
    async connect() {
      throw new Error("connect() is not used by markRetryable().");
    },
  };
  const store = createOrganizationInvitationResendStore(pool, { subjectHashSecret: "unit-test-better-auth-secret-32chars" });
  assert.equal(
    await store.markRetryable({ outboxId: "outbox-id", leaseToken: "lease-token" }),
    true,
  );
});


test("generation health report returns aggregate outbox age and quota denial counts", async () => {
  const pool = {
    async query(sql) {
      if (sql.includes("FROM auth.organization_invitation_resend_outbox")) {
        return {
          rows: [{
            status: "provider_accepted",
            count: "2",
            oldest_age_seconds: "480",
            expired_lease_count: "0",
            retryable_ready_count: "0",
            provider_accepted_over_5m: "1",
          }],
          rowCount: 1,
        };
      }
      if (sql.includes("FROM auth.organization_invitation_resend_quota_window")) {
        return {
          rows: [{
            quota_kind: "request",
            active_subjects: "4",
            attempts: "240",
            denied_attempts: "3",
          }],
          rowCount: 1,
        };
      }
      throw new Error("Unexpected health query.");
    },
    async connect() {
      throw new Error("connect() is not used by getGenerationStats().");
    },
  };
  const report = await createOrganizationInvitationResendStore(pool, { subjectHashSecret: "unit-test-better-auth-secret-32chars" }).getGenerationStats();
  assert.deepEqual(report, {
    outbox: [{
      status: "provider_accepted",
      count: 2,
      oldestAgeSeconds: 480,
      expiredLeaseCount: 0,
      retryableReadyCount: 0,
      providerAcceptedOverFiveMinutes: 1,
    }],
    quotas: [{
      kind: "request",
      activeSubjects: 4,
      attempts: 240,
      deniedAttempts: 3,
    }],
  });
  assert.equal(JSON.stringify(report).includes("subject_hash"), false);
  assert.equal(JSON.stringify(report).includes("invitation_id"), false);
});
