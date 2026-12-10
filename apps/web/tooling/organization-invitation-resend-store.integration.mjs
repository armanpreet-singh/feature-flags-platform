import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { Pool } from "pg";

import { createOrganizationInvitationResendStore } from "../lib/organization-invitation-resend-store.mjs";

/**
 * Exercises shared claims and quotas through two independent PostgreSQL pools.
 * The supplied createInvitation callback uses the same Better Auth fixture
 * session as the surrounding auth-flow integration test.
 */
export async function verifyOrganizationInvitationResendStore({
  databaseUrl,
  pool,
  organizationId,
  ownerUserId,
  createInvitation,
}) {
  assert.ok(databaseUrl);
  assert.ok(pool);
  assert.equal(typeof createInvitation, "function");

  const secondPool = new Pool({
    connectionString: databaseUrl,
    max: 2,
    connectionTimeoutMillis: 5_000,
  });
  const firstStore = createOrganizationInvitationResendStore(pool);
  const secondStore = createOrganizationInvitationResendStore(secondPool);
  const createdInvitationIds = [];
  const quotaSubjects = [];

  async function makeInvitation(label) {
    const id = await createInvitation(label + "-" + randomUUID() + "@example.test");
    assert.equal(typeof id, "string");
    createdInvitationIds.push(id);
    return id;
  }

  function generation(at, invitationId) {
    return {
      organizationId,
      invitationId,
      generationAt: at,
      generationDigest: createHash("sha256")
        .update(organizationId + "|" + invitationId + "|" + randomUUID())
        .digest("hex"),
      requesterId: ownerUserId,
      authorize: async () => {},
      nextExpiresAt: new Date(Date.now() + 8 * 24 * 60 * 60 * 1_000),
    };
  }

  try {
    // Two independent application pools must share the same per-user quota.
    const quotaSubject = "durable-resend-quota-" + randomUUID();
    quotaSubjects.push(quotaSubject);
    const quotaResults = await Promise.all([
      firstStore.consumeQuota(quotaSubject, "request", 2),
      secondStore.consumeQuota(quotaSubject, "request", 2),
    ]);
    assert.deepEqual(
      quotaResults.map((result) => result.allowed),
      [true, true],
    );
    assert.deepEqual(
      quotaResults.map((result) => result.count).sort((a, b) => a - b),
      [1, 2],
      "Concurrent writes from independent pools must increment one shared counter",
    );
    const quotaDenied = await firstStore.consumeQuota(quotaSubject, "request", 2);
    assert.equal(quotaDenied.allowed, false);
    assert.ok(quotaDenied.retryAfterSeconds > 0);
    const providerQuota = await secondStore.consumeQuota(quotaSubject, "provider", 10);
    assert.equal(providerQuota.allowed, true, "Request and provider budgets are separate shared quota kinds");

    // A durable generation row is the cross-instance serialization point.
    const competingInvitationId = await makeInvitation("competing-generation");
    const competingAt = new Date(
      Math.floor(Date.now() / (60 * 60 * 1_000)) * (60 * 60 * 1_000),
    );
    const competingInput = generation(competingAt, competingInvitationId);
    const competingClaims = await Promise.all([
      firstStore.claimGeneration(competingInput),
      secondStore.claimGeneration(competingInput),
    ]);
    assert.deepEqual(
      competingClaims.map((claim) => claim.kind).sort(),
      ["acquired", "busy"],
      "Only one independent pool may own a live generation lease",
    );
    const acquiredClaim = competingClaims.find((claim) => claim.kind === "acquired");
    assert.ok(acquiredClaim);

    // The claim transaction is committed before provider I/O. A cancellation
    // from the second pool therefore updates auth.invitation immediately.
    const cancelResult = await secondPool.query(
      `UPDATE auth.invitation
       SET "status" = 'canceled'
       WHERE "id" = $1 AND "organizationId" = $2 AND "status" = 'pending'`,
      [competingInvitationId, organizationId],
    );
    assert.equal(cancelResult.rowCount, 1, "Cancellation must not wait for a provider-held invitation lock");
    const acceptedAfterCancel = await firstStore.markProviderAccepted({
      outboxId: acquiredClaim.outboxId,
      leaseToken: acquiredClaim.leaseToken,
    });
    assert.equal(
      acceptedAfterCancel,
      "accepted_not_pending",
      "A provider acceptance racing cancellation must be durably recorded without resurrecting the invitation",
    );

    // Simulate a process restart after provider acceptance but before expiry
    // persistence: the second independent store must discover and reconcile
    // the durable accepted row without creating another provider attempt.
    const recoveryInvitationId = await makeInvitation("accepted-recovery");
    const recoveryAt = new Date(
      Math.floor(Date.now() / (60 * 60 * 1_000)) * (60 * 60 * 1_000),
    );
    const recoveryInput = generation(recoveryAt, recoveryInvitationId);
    const recoveryClaim = await firstStore.claimGeneration(recoveryInput);
    assert.equal(recoveryClaim.kind, "acquired");
    assert.equal(
      await firstStore.markProviderAccepted({
        outboxId: recoveryClaim.outboxId,
        leaseToken: recoveryClaim.leaseToken,
      }),
      "provider_accepted",
    );

    // The original invitation expiry can pass while a provider-accepted
    // outbox row awaits reconciliation after a process restart. Existing
    // accepted work must still converge; this must not become a new send.
    await pool.query(
      'UPDATE auth.invitation SET "expiresAt" = clock_timestamp() - INTERVAL \'1 minute\' WHERE "id" = $1',
      [recoveryInvitationId],
    );
    const afterRestart = await secondStore.claimGeneration({
      ...recoveryInput,
      allowCreate: false,
    });
    assert.equal(afterRestart.kind, "accepted");
    assert.equal(afterRestart.outboxId, recoveryClaim.outboxId);
    const reconciled = await secondStore.completeAcceptedGeneration({
      organizationId,
      invitationId: recoveryInvitationId,
      outboxId: afterRestart.outboxId,
    });
    assert.equal(reconciled.kind, "completed");

    const persistedInvitation = await secondPool.query(
      `SELECT "status", "expiresAt"
       FROM auth.invitation
       WHERE "id" = $1 AND "organizationId" = $2`,
      [recoveryInvitationId, organizationId],
    );
    assert.equal(persistedInvitation.rows[0]?.status, "pending");
    assert.equal(
      new Date(persistedInvitation.rows[0].expiresAt).getTime(),
      reconciled.expiresAt.getTime(),
      "Accepted delivery expiry must be durably reconciled before returning success",
    );

    const subsequentRetry = await firstStore.claimGeneration(recoveryInput);
    assert.equal(subsequentRetry.kind, "completed");
    assert.equal(
      subsequentRetry.expiresAt.getTime(),
      reconciled.expiresAt.getTime(),
      "A retry from another process must reuse the completed generation receipt",
    );

    // A retryable claim from the previous hour must be resumed with its
    // original provider key/expiry rather than creating a new hour's send.
    const rolloverInvitationId = await makeInvitation("generation-rollover");
    const currentHour = Math.floor(Date.now() / (60 * 60 * 1_000)) * (60 * 60 * 1_000);
    const priorHourAt = new Date(currentHour - 60 * 60 * 1_000);
    const currentHourAt = new Date(currentHour);
    const priorInput = generation(priorHourAt, rolloverInvitationId);
    const priorClaim = await firstStore.claimGeneration(priorInput);
    assert.equal(priorClaim.kind, "acquired");
    assert.equal(
      await firstStore.markRetryable({
        outboxId: priorClaim.outboxId,
        leaseToken: priorClaim.leaseToken,
        failureCode: "simulated_process_restart",
      }),
      true,
    );

    const currentInput = generation(currentHourAt, rolloverInvitationId);
    const reclaimedPriorGeneration = await secondStore.claimGeneration(currentInput);
    assert.equal(reclaimedPriorGeneration.kind, "acquired");
    assert.equal(reclaimedPriorGeneration.outboxId, priorClaim.outboxId);
    assert.equal(reclaimedPriorGeneration.generationDigest, priorInput.generationDigest);
    assert.equal(
      reclaimedPriorGeneration.nextExpiresAt.getTime(),
      priorInput.nextExpiresAt.getTime(),
      "Cross-hour retry must preserve the original claim's expiry",
    );
    assert.equal(
      await secondStore.markProviderAccepted({
        outboxId: reclaimedPriorGeneration.outboxId,
        leaseToken: reclaimedPriorGeneration.leaseToken,
      }),
      "provider_accepted",
    );
    const rolloverReconciled = await firstStore.completeAcceptedGeneration({
      organizationId,
      invitationId: rolloverInvitationId,
      outboxId: reclaimedPriorGeneration.outboxId,
    });
    assert.equal(rolloverReconciled.kind, "completed");
    assert.equal(
      rolloverReconciled.expiresAt.getTime(),
      priorInput.nextExpiresAt.getTime(),
      "Cross-hour recovery persists the original accepted generation expiry",
    );

    const expiredWithoutClaimId = await makeInvitation("expired-without-claim");
    await pool.query(
      'UPDATE auth.invitation SET "expiresAt" = clock_timestamp() - INTERVAL \'1 minute\' WHERE "id" = $1',
      [expiredWithoutClaimId],
    );
    const expiredWithoutClaim = await secondStore.claimGeneration({
      ...generation(new Date(currentHour), expiredWithoutClaimId),
      allowCreate: false,
    });
    assert.deepEqual(expiredWithoutClaim, { kind: "expired" });
    const absentExpiredClaim = await pool.query(
      `SELECT COUNT(*)::integer AS count
       FROM auth.organization_invitation_resend_outbox
       WHERE invitation_id = $1`,
      [expiredWithoutClaimId],
    );
    assert.equal(absentExpiredClaim.rows[0].count, 0, "Expired invitations without prior claims must not create outbox rows");

    // Retry backoff is durable and generation attempts are bounded. A second
    // process must observe the cooldown, and a terminal failed generation
    // must block later-hour sends until an operator resolves it.
    const retryLimitInvitationId = await makeInvitation("retry-limit");
    const retryStore = createOrganizationInvitationResendStore(secondPool, {
      maxGenerationAttempts: 1,
    });
    const retryInput = generation(new Date(currentHour), retryLimitInvitationId);
    const firstRetryClaim = await retryStore.claimGeneration(retryInput);
    assert.equal(firstRetryClaim.kind, "acquired");
    assert.equal(
      await retryStore.markRetryable({
        outboxId: firstRetryClaim.outboxId,
        leaseToken: firstRetryClaim.leaseToken,
        failureCode: "simulated_provider_failure",
      }),
      true,
    );
    const cooldown = await firstStore.claimGeneration(retryInput);
    assert.equal(cooldown.kind, "busy");
    assert.ok(cooldown.retryAfterSeconds > 0);

    await pool.query(
      `UPDATE auth.organization_invitation_resend_outbox
       SET next_attempt_at = clock_timestamp() - INTERVAL '1 second'
       WHERE id = $1`,
      [firstRetryClaim.outboxId],
    );
    const exhausted = await retryStore.claimGeneration(retryInput);
    assert.deepEqual(exhausted, {
      kind: "failed",
      outboxId: firstRetryClaim.outboxId,
    });
    const laterHourRetry = await secondStore.claimGeneration(
      generation(new Date(currentHour + 60 * 60 * 1_000), retryLimitInvitationId),
    );
    assert.deepEqual(laterHourRetry, {
      kind: "failed",
      outboxId: firstRetryClaim.outboxId,
    });
  } finally {
    if (createdInvitationIds.length > 0) {
      await pool.query(
        'DELETE FROM auth.invitation WHERE "id" = ANY($1::text[])',
        [createdInvitationIds],
      );
    }
    if (quotaSubjects.length > 0) {
      const hashes = quotaSubjects.map((subjectId) =>
        createHash("sha256").update(subjectId).digest("hex"),
      );
      await pool.query(
        "DELETE FROM auth.organization_invitation_resend_quota_window WHERE subject_hash = ANY($1::char(64)[])",
        [hashes],
      );
    }
    await secondPool.end();
  }
}
