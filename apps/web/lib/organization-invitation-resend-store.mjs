import { createHmac, randomUUID } from "node:crypto";

/**
 * PostgreSQL-backed shared state for organization invitation resends.
 * The module accepts a pg Pool-like object so multiple instances can share the
 * same tables while using independent connection pools.
 */

const QUOTA_WINDOW_EPOCH = "2000-01-01 00:00:00+00";

export function hashInvitationResendQuotaSubject(subjectId, secret) {
  if (typeof subjectId !== "string" || subjectId.length === 0) {
    throw new TypeError("subjectId must be a non-empty string.");
  }
  if (typeof secret !== "string" || secret.length < 32) {
    throw new TypeError("secret must contain at least 32 characters.");
  }
  return createHmac("sha256", secret)
    .update("feature-flags:organization-invitation-resend:quota-subject:v1:")
    .update(subjectId)
    .digest("hex");
}

export function createOrganizationInvitationResendStore(pool, options = {}) {
  if (!pool || typeof pool.query !== "function" || typeof pool.connect !== "function") {
    throw new TypeError("pool must expose pg Pool query() and connect() methods.");
  }
  const idFactory = options.idFactory ?? randomUUID;
  const defaultLeaseMs = options.leaseMs ?? 30_000;
  const maxGenerationAttempts = options.maxGenerationAttempts ?? 5;
  const subjectHashSecret = options.subjectHashSecret ?? process.env.BETTER_AUTH_SECRET;
  if (typeof subjectHashSecret !== "string" || subjectHashSecret.length < 32) {
    throw new TypeError("subjectHashSecret or BETTER_AUTH_SECRET must contain at least 32 characters.");
  }

  if (!Number.isSafeInteger(maxGenerationAttempts) || maxGenerationAttempts < 1 || maxGenerationAttempts > 20) {
    throw new RangeError("maxGenerationAttempts must be an integer from 1 through 20.");
  }

  if (!Number.isSafeInteger(defaultLeaseMs) || defaultLeaseMs < 10_000) {
    throw new RangeError("leaseMs must be an integer of at least 10000.");
  }

  async function consumeQuota(subjectId, quotaKind, limit) {
    if (quotaKind !== "request" && quotaKind !== "provider") {
      throw new TypeError("quotaKind must be request or provider.");
    }
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 10_000) {
      throw new RangeError("limit must be an integer from 1 through 10000.");
    }
    const subjectHash = hashInvitationResendQuotaSubject(subjectId, subjectHashSecret);
    const result = await pool.query(
      `WITH clock AS (
         SELECT clock_timestamp() AS now_at
       ),
       bucket AS (
         SELECT
           now_at,
           date_bin(
             INTERVAL '1 hour',
             now_at,
             TIMESTAMPTZ '${QUOTA_WINDOW_EPOCH}'
           ) AS hour_start
         FROM clock
       )
       INSERT INTO auth.organization_invitation_resend_quota_window
         (subject_hash, quota_kind, hour_start, attempt_count, updated_at)
       SELECT $1, $2, hour_start, 1, now_at
       FROM bucket
       ON CONFLICT (subject_hash, quota_kind, hour_start)
       DO UPDATE SET
         attempt_count = CASE
           WHEN auth.organization_invitation_resend_quota_window.attempt_count < $3
             THEN auth.organization_invitation_resend_quota_window.attempt_count + 1
           ELSE auth.organization_invitation_resend_quota_window.attempt_count
         END,
         denied_count = CASE
           WHEN auth.organization_invitation_resend_quota_window.attempt_count >= $3
             THEN LEAST(10000, auth.organization_invitation_resend_quota_window.denied_count + 1)
           ELSE auth.organization_invitation_resend_quota_window.denied_count
         END,
         updated_at = EXCLUDED.updated_at
       RETURNING
         attempt_count,
         denied_count,
         hour_start,
         GREATEST(
           1,
           CEIL(EXTRACT(EPOCH FROM (
             hour_start + INTERVAL '1 hour' - clock_timestamp()
           )))::integer
         ) AS retry_after_seconds`,
      [subjectHash, quotaKind, limit],
    );
    const quotaRow = result.rows[0];
    const allowed = Number(quotaRow.attempt_count) <= limit &&
      Number(quotaRow.denied_count) === 0;
    if (allowed) {
      return {
        allowed: true,
        count: Number(quotaRow.attempt_count),
        deniedCount: Number(quotaRow.denied_count),
        retryAfterSeconds: 0,
      };
    }

    return {
      allowed: false,
      count: limit,
      deniedCount: Number(quotaRow.denied_count),
      retryAfterSeconds: Number(quotaRow.retry_after_seconds ?? 60),
    };
  }

  async function claimGeneration(input) {
    const {
      organizationId,
      invitationId,
      generationAt,
      generationDigest,
      requesterId,
      nextExpiresAt,
      authorize,
      leaseMs = defaultLeaseMs,
      allowCreate = true,
    } = input ?? {};
    if (!organizationId || !invitationId || !requesterId) {
      throw new TypeError("organizationId, invitationId and requesterId are required.");
    }
    if (typeof authorize !== "function") {
      throw new TypeError("authorize must be an async permission-check callback.");
    }
    if (typeof generationDigest !== "string" || !/^[0-9a-f]{64}$/.test(generationDigest)) {
      throw new TypeError("generationDigest must be a 64-character lowercase hexadecimal digest.");
    }
    if (!(generationAt instanceof Date) || Number.isNaN(generationAt.getTime())) {
      throw new TypeError("generationAt must be a valid Date.");
    }
    if (!(nextExpiresAt instanceof Date) || Number.isNaN(nextExpiresAt.getTime())) {
      throw new TypeError("nextExpiresAt must be a valid Date.");
    }
    if (!Number.isSafeInteger(leaseMs) || leaseMs < 10_000) {
      throw new RangeError("leaseMs must be an integer of at least 10000.");
    }
    const requesterHash = hashInvitationResendQuotaSubject(requesterId, subjectHashSecret);
    const leaseToken = idFactory();
    const outboxId = idFactory();
    const client = await pool.connect();
    let transactionOpen = false;
    let releaseError;
    try {
      try {
        await client.query("BEGIN");
        transactionOpen = true;
      } catch (beginError) {
        releaseError = beginError instanceof Error
          ? beginError
          : new Error("The resend transaction could not begin.");
        throw beginError;
      }
      await client.query("SELECT set_config('lock_timeout', $1, true)", ["5s"]);
      await client.query("SELECT set_config('statement_timeout', $1, true)", ["5s"]);
      await client.query(
        "SELECT set_config('idle_in_transaction_session_timeout', $1, true)",
        ["4s"],
      );

      // Lock the canonical invitation first. The permission re-check runs
      // within this short transaction, then the generation claim commits
      // before provider I/O. Lifecycle mutations use the same invitation ->
      // outbox lock order through the migration trigger.
      const invitationLockStartedAt = Date.now();
      const invitationLock = await client.query(
        `SELECT "status", "expiresAt"
         FROM auth.invitation
         WHERE "id" = $1 AND "organizationId" = $2
         FOR UPDATE`,
        [invitationId, organizationId],
      );
      const invitationLockWaitMs = Date.now() - invitationLockStartedAt;
      if (invitationLockWaitMs >= 500) {
        console.warn("Organization invitation resend lock wait observed.", {
          invitationLockWaitMs,
          resendPoolTotalCount: pool.totalCount ?? null,
          resendPoolIdleCount: pool.idleCount ?? null,
          resendPoolWaitingCount: pool.waitingCount ?? null,
        });
      }
      if (!invitationLock.rows[0]) {
        await client.query("COMMIT");
        transactionOpen = false;
        return { kind: "not_found" };
      }
      await authorize();
      if (invitationLock.rows[0].status !== "pending") {
        await client.query("COMMIT");
        transactionOpen = false;
        return { kind: "not_pending" };
      }
      const expiryClockResult = await client.query("SELECT clock_timestamp() AS now_at");
      const lockedExpiry = new Date(invitationLock.rows[0].expiresAt);
      const lockedNow = new Date(expiryClockResult.rows[0]?.now_at);
      if (Number.isNaN(lockedExpiry.getTime()) || Number.isNaN(lockedNow.getTime())) {
        throw new Error("The invitation expiry or database clock is invalid.");
      }
      const invitationExpired = lockedExpiry.getTime() <= lockedNow.getTime();

      // An accepted-but-unreconciled or expired in-flight generation takes
      // precedence over a newer hour bucket. This prevents a process restart
      // or hour boundary from creating a second provider attempt.
      const unresolvedResult = await client.query(
        `SELECT id, status, generation_digest, next_expires_at,
                lease_expires_at, attempt_count, next_attempt_at,
                (lease_expires_at > clock_timestamp()) AS lease_active,
                (next_attempt_at <= clock_timestamp()) AS retry_ready,
                GREATEST(1, CEIL(EXTRACT(EPOCH FROM (
                  next_attempt_at - clock_timestamp()
                )))::integer) AS retry_after_seconds
         FROM auth.organization_invitation_resend_outbox
         WHERE organization_id = $1
           AND invitation_id = $2
           AND status IN ('sending', 'provider_accepted', 'retryable', 'failed')
         ORDER BY generation_at DESC
         LIMIT 1
         FOR UPDATE`,
        [organizationId, invitationId],
      );
      const unresolved = unresolvedResult.rows[0];
      if (unresolved) {
        if (unresolved.status === "provider_accepted") {
          await client.query("COMMIT");
          transactionOpen = false;
          return {
            kind: "accepted",
            outboxId: unresolved.id,
            expiresAt: new Date(unresolved.next_expires_at),
          };
        }
        if (invitationExpired) {
          await client.query("COMMIT");
          transactionOpen = false;
          return { kind: "expired", outboxId: unresolved.id };
        }
        if (allowCreate === false) {
          await client.query("COMMIT");
          transactionOpen = false;
          return { kind: "expired", outboxId: unresolved.id };
        }
        if (unresolved.status === "failed") {
          await client.query("COMMIT");
          transactionOpen = false;
          return { kind: "failed", outboxId: unresolved.id };
        }
        if (
          unresolved.status === "sending" && unresolved.lease_active === true
        ) {
          await client.query("COMMIT");
          transactionOpen = false;
          return {
            kind: "busy",
            outboxId: unresolved.id,
            retryAfterSeconds: 5,
          };
        }
        if (
          unresolved.status === "retryable" &&
          unresolved.retry_ready !== true
        ) {
          await client.query("COMMIT");
          transactionOpen = false;
          return {
            kind: "busy",
            outboxId: unresolved.id,
            retryAfterSeconds: Number(unresolved.retry_after_seconds ?? 5),
          };
        }
        if (Number(unresolved.attempt_count) >= maxGenerationAttempts) {
          await client.query(
            `UPDATE auth.organization_invitation_resend_outbox
             SET status = 'failed',
                 lease_token = NULL,
                 lease_expires_at = NULL,
                 updated_at = clock_timestamp()
             WHERE id = $1 AND status IN ('sending', 'retryable')`,
            [unresolved.id],
          );
          await client.query("COMMIT");
          transactionOpen = false;
          return { kind: "failed", outboxId: unresolved.id };
        }
        const reclaimed = await client.query(
          `UPDATE auth.organization_invitation_resend_outbox
           SET status = 'sending',
               requester_hash = $2,
               attempt_count = attempt_count + 1,
               lease_token = $3,
               lease_expires_at = clock_timestamp() + ($4::integer * INTERVAL '1 millisecond'),
               last_failure_code = NULL,
               updated_at = clock_timestamp()
           WHERE id = $1 AND status IN ('sending', 'retryable')
           RETURNING id, generation_digest, next_expires_at, attempt_count`,
          [unresolved.id, requesterHash, leaseToken, leaseMs],
        );
        if (!reclaimed.rows[0]) {
          throw new Error("The unresolved resend generation could not be reclaimed.");
        }
        await client.query("COMMIT");
        transactionOpen = false;
        return {
          kind: "acquired",
          outboxId: unresolved.id,
          leaseToken,
          generationDigest: reclaimed.rows[0].generation_digest,
          nextExpiresAt: new Date(reclaimed.rows[0].next_expires_at),
          attemptCount: Number(reclaimed.rows[0].attempt_count),
        };
      }

      if (invitationExpired) {
        await client.query("COMMIT");
        transactionOpen = false;
        return { kind: "expired" };
      }

      if (allowCreate === false) {
        const existingResult = await client.query(
          `SELECT id, status, next_expires_at,
                  (next_expires_at > clock_timestamp()) AS expiry_active
           FROM auth.organization_invitation_resend_outbox
           WHERE organization_id = $1
             AND invitation_id = $2
             AND status IN ('completed', 'provider_accepted', 'cancelled', 'accepted_not_pending')
           ORDER BY generation_at DESC
           LIMIT 1
           FOR UPDATE`,
          [organizationId, invitationId],
        );
        const existing = existingResult.rows[0];
        await client.query("COMMIT");
        transactionOpen = false;
        if (existing?.status === "provider_accepted") {
          return {
            kind: "accepted",
            outboxId: existing.id,
            expiresAt: new Date(existing.next_expires_at),
          };
        }
        if (existing?.status === "completed" && existing.expiry_active === true) {
          return {
            kind: "completed",
            outboxId: existing.id,
            expiresAt: new Date(existing.next_expires_at),
          };
        }
        if (existing?.status === "cancelled" || existing?.status === "accepted_not_pending") {
          return { kind: "not_pending", outboxId: existing.id };
        }
        return { kind: "expired" };
      }

      const inserted = await client.query(
        `INSERT INTO auth.organization_invitation_resend_outbox
          (id, organization_id, invitation_id, generation_at, generation_digest,
           requester_hash, next_expires_at, status, attempt_count,
           lease_token, lease_expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'sending', 1, $8,
           clock_timestamp() + ($9::integer * INTERVAL '1 millisecond'))
         ON CONFLICT (organization_id, invitation_id, generation_at) DO NOTHING
         RETURNING id, generation_digest, next_expires_at`,
        [
          outboxId,
          organizationId,
          invitationId,
          generationAt,
          generationDigest,
          requesterHash,
          nextExpiresAt,
          leaseToken,
          leaseMs,
        ],
      );
      if (inserted.rows[0]) {
        await client.query("COMMIT");
        transactionOpen = false;
        return {
          kind: "acquired",
          outboxId,
          leaseToken,
          generationDigest: inserted.rows[0].generation_digest,
          nextExpiresAt: new Date(inserted.rows[0].next_expires_at),
          attemptCount: 1,
        };
      }

      // Two callers can both observe no unresolved row before either insert
      // commits. The unique hour-generation constraint arbitrates that race.
      const existingResult = await client.query(
        `SELECT id, status, generation_digest, next_expires_at, attempt_count,
                (lease_expires_at > clock_timestamp()) AS lease_active
         FROM auth.organization_invitation_resend_outbox
         WHERE organization_id = $1 AND invitation_id = $2 AND generation_at = $3
         FOR UPDATE`,
        [organizationId, invitationId, generationAt],
      );
      const existing = existingResult.rows[0];
      if (!existing) {
        throw new Error("The resend generation conflicted but could not be read.");
      }
      if (existing.status === "completed") {
        await client.query("COMMIT");
        transactionOpen = false;
        return {
          kind: "completed",
          outboxId: existing.id,
          expiresAt: new Date(existing.next_expires_at),
        };
      }
      if (existing.status === "provider_accepted") {
        await client.query("COMMIT");
        transactionOpen = false;
        return {
          kind: "accepted",
          outboxId: existing.id,
          expiresAt: new Date(existing.next_expires_at),
        };
      }
      if (existing.status === "accepted_not_pending" || existing.status === "cancelled") {
        await client.query("COMMIT");
        transactionOpen = false;
        return { kind: "not_pending", outboxId: existing.id };
      }
      if (existing.status === "failed") {
        await client.query("COMMIT");
        transactionOpen = false;
        return { kind: "failed", outboxId: existing.id };
      }
      if (existing.status === "sending" && existing.lease_active === true) {
        await client.query("COMMIT");
        transactionOpen = false;
        return {
          kind: "busy",
          outboxId: existing.id,
          retryAfterSeconds: 5,
        };
      }

      const reclaimed = await client.query(
        `UPDATE auth.organization_invitation_resend_outbox
         SET status = 'sending',
             requester_hash = $2,
             attempt_count = attempt_count + 1,
             lease_token = $3,
             lease_expires_at = clock_timestamp() + ($4::integer * INTERVAL '1 millisecond'),
             last_failure_code = NULL,
             updated_at = clock_timestamp()
         WHERE id = $1
           AND status IN ('sending', 'retryable')
         RETURNING id, generation_digest, next_expires_at, attempt_count`,
        [existing.id, requesterHash, leaseToken, leaseMs],
      );
      if (!reclaimed.rows[0]) {
        throw new Error("The resend generation could not be reclaimed.");
      }
      await client.query("COMMIT");
      transactionOpen = false;
      return {
        kind: "acquired",
        outboxId: existing.id,
        leaseToken,
        generationDigest: reclaimed.rows[0].generation_digest,
        nextExpiresAt: new Date(reclaimed.rows[0].next_expires_at),
        attemptCount: Number(reclaimed.rows[0].attempt_count),
      };
    } catch (error) {
      if (transactionOpen) {
        try {
          await client.query("ROLLBACK");
          transactionOpen = false;
        } catch (rollbackError) {
          releaseError = rollbackError instanceof Error
            ? rollbackError
            : new Error("The resend transaction rollback failed.");
        }
      }
      throw error;
    } finally {
      client.release(releaseError);
    }
  }

  async function markProviderAccepted({ outboxId, leaseToken }) {
    const result = await pool.query(
      `UPDATE auth.organization_invitation_resend_outbox AS outbox
       SET status = CASE
             WHEN EXISTS (
               SELECT 1 FROM auth.invitation
               WHERE "id" = outbox.invitation_id AND "status" = 'pending'
             ) THEN 'provider_accepted'
             ELSE 'accepted_not_pending'
           END,
           provider_accepted_at = COALESCE(provider_accepted_at, clock_timestamp()),
           lease_token = NULL,
           lease_expires_at = NULL,
           updated_at = clock_timestamp()
       WHERE id = $1 AND status IN ('sending', 'cancelled') AND lease_token = $2
       RETURNING status`,
      [outboxId, leaseToken],
    );
    return result.rows[0]?.status ?? false;
  }

  async function markRetryable({ outboxId, leaseToken, failureCode = "provider_error" }) {
    const safeFailureCode = /^[a-z0-9_]{1,48}$/.test(failureCode)
      ? failureCode
      : "provider_error";
    const result = await pool.query(
      `UPDATE auth.organization_invitation_resend_outbox
       SET status = 'retryable',
           last_failure_code = $3,
           attempt_count = CASE
             WHEN $3 IN (
               'authorization_revoked',
               'invitation_not_pending',
               'quota_store_unavailable',
               'provider_quota'
             ) THEN GREATEST(0, attempt_count - 1)
             ELSE attempt_count
           END,
           lease_token = NULL,
           lease_expires_at = NULL,
           next_attempt_at = clock_timestamp() +
             (LEAST(60, 5 * power(2, GREATEST(0, attempt_count - 1))) * INTERVAL '1 second'),
           updated_at = clock_timestamp()
       WHERE id = $1 AND status = 'sending' AND lease_token = $2
       RETURNING id`,
      [outboxId, leaseToken, safeFailureCode],
    );
    return result.rowCount === 1;
  }

  async function completeAcceptedGeneration({ organizationId, invitationId, outboxId }) {
    const client = await pool.connect();
    let transactionOpen = false;
    let releaseError;
    try {
      try {
        await client.query("BEGIN");
        transactionOpen = true;
      } catch (beginError) {
        releaseError = beginError instanceof Error
          ? beginError
          : new Error("The resend reconciliation transaction could not begin.");
        throw beginError;
      }
      await client.query("SELECT set_config('lock_timeout', $1, true)", ["5s"]);
      await client.query("SELECT set_config('statement_timeout', $1, true)", ["5s"]);
      await client.query(
        "SELECT set_config('idle_in_transaction_session_timeout', $1, true)",
        ["4s"],
      );
      // Read the durable outbox state without locking it. Maintain a
      // consistent invitation -> outbox lock order: cancellation updates the
      // invitation first and its trigger then marks the outbox row inactive.
      const generation = await client.query(
        `SELECT status, next_expires_at
         FROM auth.organization_invitation_resend_outbox
         WHERE id = $1 AND organization_id = $2 AND invitation_id = $3`,
        [outboxId, organizationId, invitationId],
      );
      const row = generation.rows[0];
      if (!row) throw new Error("The accepted resend generation was not found.");
      if (row.status === "completed") {
        await client.query("COMMIT");
        transactionOpen = false;
        return { kind: "completed", expiresAt: new Date(row.next_expires_at) };
      }
      if (row.status === "accepted_not_pending" || row.status === "cancelled") {
        await client.query("COMMIT");
        transactionOpen = false;
        return { kind: "not_pending" };
      }
      if (row.status !== "provider_accepted") {
        throw new Error("The resend generation has not been accepted by the provider.");
      }

      const invitationUpdate = await client.query(
        `UPDATE auth.invitation
         SET "expiresAt" = GREATEST("expiresAt", $3)
         WHERE "id" = $1 AND "organizationId" = $2 AND "status" = 'pending'
         RETURNING "expiresAt"`,
        [invitationId, organizationId, row.next_expires_at],
      );
      if (invitationUpdate.rowCount !== 1) {
        await client.query(
          `UPDATE auth.organization_invitation_resend_outbox
           SET status = 'accepted_not_pending', updated_at = clock_timestamp()
           WHERE id = $1
             AND organization_id = $2
             AND invitation_id = $3
             AND status = 'provider_accepted'`,
          [outboxId, organizationId, invitationId],
        );
        await client.query("COMMIT");
        transactionOpen = false;
        return { kind: "not_pending" };
      }
      const completedUpdate = await client.query(
        `UPDATE auth.organization_invitation_resend_outbox
         SET status = 'completed',
             next_expires_at = $2,
             completed_at = clock_timestamp(),
             updated_at = clock_timestamp()
         WHERE id = $1
           AND organization_id = $3
           AND invitation_id = $4
           AND status = 'provider_accepted'
         RETURNING status`,
        [outboxId, invitationUpdate.rows[0].expiresAt, organizationId, invitationId],
      );
      if (completedUpdate.rowCount !== 1) {
        const latestState = await client.query(
          `SELECT status, next_expires_at
           FROM auth.organization_invitation_resend_outbox
           WHERE id = $1 AND organization_id = $2 AND invitation_id = $3`,
          [outboxId, organizationId, invitationId],
        );
        if (latestState.rows[0]?.status === "accepted_not_pending" ||
            latestState.rows[0]?.status === "cancelled") {
          await client.query("COMMIT");
          transactionOpen = false;
          return { kind: "not_pending" };
        }
        if (latestState.rows[0]?.status === "completed") {
          await client.query("COMMIT");
          transactionOpen = false;
          return {
            kind: "completed",
            expiresAt: new Date(latestState.rows[0].next_expires_at),
          };
        }
        throw new Error("The accepted resend generation could not be finalized.");
      }
      await client.query("COMMIT");
      transactionOpen = false;
      return {
        kind: "completed",
        expiresAt: new Date(invitationUpdate.rows[0].expiresAt),
      };
    } catch (error) {
      if (transactionOpen) {
        try {
          await client.query("ROLLBACK");
          transactionOpen = false;
        } catch (rollbackError) {
          releaseError = rollbackError instanceof Error
            ? rollbackError
            : new Error("The resend reconciliation rollback failed.");
        }
      }
      throw error;
    } finally {
      client.release(releaseError);
    }
  }

  async function getGenerationStats() {
    const [outboxResult, quotaResult] = await Promise.all([
      pool.query(
        `SELECT
           status,
           COUNT(*)::integer AS count,
           EXTRACT(EPOCH FROM (
             clock_timestamp() - MIN(
               CASE
                 WHEN status = 'provider_accepted' THEN provider_accepted_at
                 ELSE created_at
               END
             )
           ))::integer AS oldest_age_seconds,
           COUNT(*) FILTER (
             WHERE status = 'sending' AND lease_expires_at <= clock_timestamp()
           )::integer AS expired_lease_count,
           COUNT(*) FILTER (
             WHERE status = 'retryable' AND next_attempt_at <= clock_timestamp()
           )::integer AS retryable_ready_count,
           COUNT(*) FILTER (
             WHERE status = 'provider_accepted'
               AND provider_accepted_at <= clock_timestamp() - INTERVAL '5 minutes'
           )::integer AS provider_accepted_over_5m
         FROM auth.organization_invitation_resend_outbox
         GROUP BY status
         ORDER BY status`,
      ),
      pool.query(
        `SELECT
           quota_kind,
           COUNT(*)::integer AS active_subjects,
           COALESCE(SUM(attempt_count), 0)::bigint AS attempts,
           COALESCE(SUM(denied_count), 0)::bigint AS denied_attempts
         FROM auth.organization_invitation_resend_quota_window
         WHERE hour_start = date_bin(
           INTERVAL '1 hour',
           clock_timestamp(),
           TIMESTAMPTZ '${QUOTA_WINDOW_EPOCH}'
         )
         GROUP BY quota_kind
         ORDER BY quota_kind`,
      ),
    ]);
    return {
      outbox: outboxResult.rows.map((row) => ({
        status: row.status,
        count: Number(row.count),
        oldestAgeSeconds: Number(row.oldest_age_seconds ?? 0),
        expiredLeaseCount: Number(row.expired_lease_count ?? 0),
        retryableReadyCount: Number(row.retryable_ready_count ?? 0),
        providerAcceptedOverFiveMinutes: Number(row.provider_accepted_over_5m ?? 0),
      })),
      quotas: quotaResult.rows.map((row) => ({
        kind: row.quota_kind,
        activeSubjects: Number(row.active_subjects),
        attempts: Number(row.attempts),
        deniedAttempts: Number(row.denied_attempts),
      })),
    };
  }

  return {
    consumeQuota,
    claimGeneration,
    markProviderAccepted,
    markRetryable,
    completeAcceptedGeneration,
    getGenerationStats,
  };
}
