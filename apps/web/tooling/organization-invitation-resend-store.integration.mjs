import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";

import { createOrganizationInvitationResendStore } from "../lib/organization-invitation-resend-store.mjs";

function runClaimWorker(databaseUrl, input, simulateProviderDelayMs = 0) {
  const workerPath = fileURLToPath(
    new URL("./organization-invitation-resend-store-worker.mjs", import.meta.url),
  );
  const workerInput = { ...input, simulateProviderDelayMs };
  const child = spawn(
    process.execPath,
    [workerPath, JSON.stringify(workerInput)],
    {
      env: { ...process.env, AUTH_DATABASE_URL: databaseUrl },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => { stdout += chunk; });
  child.stderr.on("data", (chunk) => { stderr += chunk; });

  const promise = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code, signal) => {
      if (code !== 0) {
        reject(new Error(
          "Resend-store worker failed (" + (signal ?? code) + "): " + stderr.slice(-4_000),
        ));
        return;
      }
      try {
        resolve(JSON.parse(stdout.trim()));
      } catch {
        reject(new Error("Resend-store worker returned invalid JSON: " + stdout.slice(-2_000)));
      }
    });
  });
  // The parent awaits every worker in its normal path and terminates stragglers
  // in finally; attach a rejection observer while polling the shared database.
  void promise.catch(() => undefined);
  return {
    promise,
    stop() {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
    },
  };
}
/**
 * Exercises shared claims and quotas through independent Node processes and
 * PostgreSQL pools. The supplied createInvitation callback uses the same
 * Better Auth fixture session as the surrounding auth-flow integration test.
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
  const subjectHashSecret = process.env.BETTER_AUTH_SECRET;
  assert.ok(subjectHashSecret && subjectHashSecret.length >= 32);
  const storeOptions = { subjectHashSecret };
  const firstStore = createOrganizationInvitationResendStore(pool, storeOptions);
  const secondStore = createOrganizationInvitationResendStore(secondPool, storeOptions);
  const createdInvitationIds = [];
  const quotaSubjects = [];
  const workers = [];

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

    // Run two independent Node processes against the same database. The
    // winning worker pauses after its claim transaction commits, simulating
    // outbound provider I/O while the parent process cancels the invitation.
    const competingInvitationId = await makeInvitation("competing-generation");
    const competingAt = new Date(
      Math.floor(Date.now() / (60 * 60 * 1_000)) * (60 * 60 * 1_000),
    );
    const competingInput = generation(competingAt, competingInvitationId);
    const workerInput = {
      organizationId,
      invitationId: competingInput.invitationId,
      generationAt: competingInput.generationAt.toISOString(),
      generationDigest: competingInput.generationDigest,
      requesterId: competingInput.requesterId,
      nextExpiresAt: competingInput.nextExpiresAt.toISOString(),
    };
    const firstWorker = runClaimWorker(databaseUrl, workerInput, 8_000);
    const secondWorker = runClaimWorker(databaseUrl, workerInput, 8_000);
    workers.push(firstWorker, secondWorker);

    let committedSendingClaim = null;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const pendingClaim = await pool.query(
        `SELECT id, status, lease_expires_at
         FROM auth.organization_invitation_resend_outbox
         WHERE organization_id = $1 AND invitation_id = $2
         ORDER BY created_at DESC
         LIMIT 1`,
        [organizationId, competingInvitationId],
      );
      if (pendingClaim.rows[0]?.status === "sending") {
        committedSendingClaim = pendingClaim.rows[0];
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(
      committedSendingClaim,
      "One independent worker must commit a sending claim before simulated provider I/O",
    );
    const firstCompletedWorker = await Promise.race([
      firstWorker.promise,
      secondWorker.promise,
    ]);
    assert.equal(
      firstCompletedWorker.claim.kind,
      "busy",
      "The losing process must observe the winner's committed claim before cancellation",
    );

    const cancelResult = await pool.query(
      `UPDATE auth.invitation
       SET "status" = 'canceled'
       WHERE "id" = $1 AND "organizationId" = $2 AND "status" = 'pending'`,
      [competingInvitationId, organizationId],
    );
    assert.equal(
      cancelResult.rowCount,
      1,
      "Cancellation must complete while the winning worker is paused outside its claim transaction",
    );

    const workerResults = await Promise.all([firstWorker.promise, secondWorker.promise]);
    const winningWorker = workerResults.find((result) => result.claim.kind === "acquired");
    const competingWorker = workerResults.find((result) => result.claim.kind !== "acquired");
    assert.ok(winningWorker, "Exactly one process must acquire the generation lease");
    assert.equal(competingWorker?.claim.kind, "busy", "The second process must observe the active shared lease");
    assert.equal(
      winningWorker.providerAcceptance,
      "accepted_not_pending",
      "A provider acceptance racing cancellation must be recorded without resurrecting the invitation",
    );
    const canceledOutbox = await pool.query(
      `SELECT status FROM auth.organization_invitation_resend_outbox WHERE id = $1`,
      [committedSendingClaim.id],
    );
    assert.equal(canceledOutbox.rows[0]?.status, "accepted_not_pending");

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
    const retryDuringCooldown = await secondStore.claimGeneration(currentInput);
    assert.equal(
      retryDuringCooldown.kind,
      "busy",
      "A retryable generation must honor its persisted backoff across hour rollover",
    );
    assert.ok(retryDuringCooldown.retryAfterSeconds > 0);

    // Advance only this disposable test row past its retry deadline. This
    // models elapsed backoff without sleeping in CI or bypassing production
    // retry policy.
    await pool.query(
      `UPDATE auth.organization_invitation_resend_outbox
       SET next_attempt_at = clock_timestamp() - INTERVAL '1 second'
       WHERE id = $1 AND status = 'retryable'`,
      [priorClaim.outboxId],
    );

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

    // Re-check expiry under the row lock instead of trusting a stale route preflight.
    const expiredAfterPreflightId = await makeInvitation("expired-after-preflight");
    const stalePreflightInput = generation(new Date(currentHour), expiredAfterPreflightId);
    await pool.query(
      'UPDATE auth.invitation SET "expiresAt" = clock_timestamp() - INTERVAL \'1 minute\' WHERE "id" = $1',
      [expiredAfterPreflightId],
    );
    const expiredAfterPreflight = await secondStore.claimGeneration(stalePreflightInput);
    assert.deepEqual(expiredAfterPreflight, { kind: "expired" });
    const stalePreflightOutbox = await pool.query(
      `SELECT COUNT(*)::integer AS count
       FROM auth.organization_invitation_resend_outbox
       WHERE invitation_id = $1`,
      [expiredAfterPreflightId],
    );
    assert.equal(stalePreflightOutbox.rows[0].count, 0,
      "Locked expiry must reject stale preflight before inserting an outbox row");

    const expiredRetryInvitationId = await makeInvitation("expired-retryable-claim");
    const expiredRetryInput = generation(new Date(currentHour), expiredRetryInvitationId);
    const expiredRetryClaim = await firstStore.claimGeneration(expiredRetryInput);
    assert.equal(expiredRetryClaim.kind, "acquired");
    assert.equal(
      await firstStore.markRetryable({
        outboxId: expiredRetryClaim.outboxId,
        leaseToken: expiredRetryClaim.leaseToken,
        failureCode: "simulated_provider_failure",
      }),
      true,
    );
    await pool.query(
      'UPDATE auth.invitation SET "expiresAt" = clock_timestamp() - INTERVAL \'1 minute\' WHERE "id" = $1',
      [expiredRetryInvitationId],
    );
    const expiredRetryAttempt = await secondStore.claimGeneration({
      ...generation(new Date(currentHour + 60 * 60 * 1_000), expiredRetryInvitationId),
      allowCreate: false,
    });
    assert.deepEqual(expiredRetryAttempt, {
      kind: "expired",
      outboxId: expiredRetryClaim.outboxId,
    });
    const retainedExpiredRetry = await pool.query(
      `SELECT status, attempt_count
       FROM auth.organization_invitation_resend_outbox
       WHERE id = $1`,
      [expiredRetryClaim.outboxId],
    );
    assert.equal(retainedExpiredRetry.rows[0].status, "retryable");
    assert.equal(retainedExpiredRetry.rows[0].attempt_count, 1,
      "An expired invitation must not reclaim or increment an unaccepted retryable provider attempt");

    // Retry backoff is durable and generation attempts are bounded. A second
    // process must observe the cooldown, and a terminal failed generation
    // must block later-hour sends until an operator resolves it.
    const retryLimitInvitationId = await makeInvitation("retry-limit");
    const retryStore = createOrganizationInvitationResendStore(secondPool, {
      ...storeOptions,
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
    for (const worker of workers) worker.stop();
    await Promise.allSettled(workers.map((worker) => worker.promise));
    if (createdInvitationIds.length > 0) {
      await pool.query(
        'DELETE FROM auth.invitation WHERE "id" = ANY($1::text[])',
        [createdInvitationIds],
      );
    }
    if (quotaSubjects.length > 0) {
      const hashes = quotaSubjects.map((subjectId) =>
        createHmac("sha256", subjectHashSecret)
          .update("feature-flags:organization-invitation-resend:quota-subject:v1:")
          .update(subjectId)
          .digest("hex"),
      );
      await pool.query(
        "DELETE FROM auth.organization_invitation_resend_quota_window WHERE subject_hash = ANY($1::char(64)[])",
        [hashes],
      );
    }
    await secondPool.end();
  }
}
