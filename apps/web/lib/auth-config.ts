import { createHmac, hkdfSync } from "node:crypto";

import { MANAGEMENT_JWT_MAX_AGE } from "@feature-flags/contracts/auth";
import { APIError } from "better-auth/api";
import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { PostgresDialect } from "kysely";
import { Pool, type PoolClient } from "pg";

import {
  isOrganizationInvitationResendRouteEnabled,
  loadBetterAuthEnvironment,
} from "./auth-environment";
import { emailAndPasswordConfiguration, emailVerificationConfiguration, passwordResetConfiguration } from "./auth-methods";
import {
  createOrganizationInvitationEmailSender,
  createVerificationEmailSender,
} from "./organization-invitation-email";
import { createPasswordResetEmailSender } from "./password-reset-email";
import {
  createResendAuthOperationRunner,
  ResendAuthCapacityError,
} from "./organization-invitation-auth-budget.mjs";
import {
  releaseResendGenerationReservation,
  tryReserveResendGeneration,
} from "./organization-invitation-generation-capacity.mjs";
import {
  consumeOrganizationInvitationResendRequestSlot,
  consumeOrganizationInvitationResendSlot,
  pruneOrganizationInvitationResendLimitWindows,
} from "./organization-invitation-resend-limit.mjs";

const environment = loadBetterAuthEnvironment();
const invitationResendIdempotencySecret = Buffer.from(
  hkdfSync(
    "sha256",
    environment.secret,
    "feature-flags-platform",
    "organization-invitation-resend-provider-idempotency-v1",
    32,
  ),
);

const deliveredInvitationIds = new Set<string>();

const RESEND_POOL_MAX_CONNECTIONS = 4;
const RESEND_POOL_ACQUIRE_TIMEOUT_MS = 5_000;
const RESEND_LOCK_TIMEOUT_MS = 15_000;
const RESEND_STATEMENT_TIMEOUT_MS = 25_000;
const RESEND_IDLE_TRANSACTION_TIMEOUT_MS = 25_000;
const AUTH_POOL_CONNECTION_TIMEOUT_MS = 5_000;
const AUTH_API_OPERATION_TIMEOUT_MS = 3_000;
const resendAuthOperationRunner = createResendAuthOperationRunner({
  maxOutstanding: 8,
  timeoutMs: AUTH_API_OPERATION_TIMEOUT_MS,
});

const pool = new Pool({
  connectionString: environment.databaseUrl,
  max: 10,
  connectionTimeoutMillis: AUTH_POOL_CONNECTION_TIMEOUT_MS,
  idleTimeoutMillis: 30_000,
});

// Avoid opening a resend-only pool during Better Auth CLI schema operations
// or when outbound invitation delivery is disabled.
type ResendPoolGlobal = typeof globalThis & {
  __organizationInvitationResendPool?: Pool;
};

const resendPoolGlobal = globalThis as ResendPoolGlobal;
let invitationResendPool: Pool | null =
  resendPoolGlobal.__organizationInvitationResendPool ?? null;

function getInvitationResendPool(): Pool {
  if (!invitationResendPool) {
    const resendPool = new Pool({
      connectionString: environment.databaseUrl,
      max: RESEND_POOL_MAX_CONNECTIONS,
      connectionTimeoutMillis: RESEND_POOL_ACQUIRE_TIMEOUT_MS,
      // Bound maintenance clock reads too; transaction code overrides this
      // with its explicit SET LOCAL statement_timeout.
      statement_timeout: 5_000,
      idleTimeoutMillis: 30_000,
    });
    resendPool.on("error", (error: Error) => {
      console.warn("Organization invitation resend pool error.", {
        errorName: error.name,
      });
    });
    invitationResendPool = resendPool;
    resendPoolGlobal.__organizationInvitationResendPool = resendPool;
  }
  return invitationResendPool;
}

export interface PendingOrganizationInvitationRecord {
  id: string;
  email: string;
  role: string | null;
  expiresAt: Date;
}

// Better Auth 1.7.25's listInvitations endpoint has no pagination.
// Keep this server-side query bounded before rows are materialized.
export async function listPendingOrganizationInvitations(
  organizationId: string,
): Promise<PendingOrganizationInvitationRecord[]> {
  const result = await pool.query<PendingOrganizationInvitationRecord>(
    `SELECT "id", "email", "role", "expiresAt"
     FROM auth.invitation
     WHERE "organizationId" = $1 AND "status" = 'pending'
     ORDER BY "createdAt" DESC, "id" DESC
     LIMIT 101`,
    [organizationId],
  );
  return result.rows;
}

const sendVerificationEmail = createVerificationEmailSender({
  configuration: environment,
});

const sendPasswordResetEmail = createPasswordResetEmailSender({
  configuration: environment,
});

const sendInvitationEmail = createOrganizationInvitationEmailSender({
  configuration: environment,
  cancelInvitation: async (invitationId) => {
    const update = await pool.query(
      'UPDATE auth.invitation SET "status" = $1 WHERE "id" = $2 AND "status" = $3',
      ["canceled", invitationId, "pending"],
    );
    if ((update.rowCount ?? 0) === 1) {
      return true;
    }

    const current = await pool.query(
      'SELECT "status" FROM auth.invitation WHERE "id" = $1 LIMIT 1',
      [invitationId],
    );
    return current.rows[0]?.status === "canceled";
  },
});

const resendInvitationEmail = createOrganizationInvitationEmailSender({
  configuration: environment,
  failureMode: "preserve",
});

// CI's stub delivery is useful for exercising the flow without an external
// provider. A production process may expose resend only with real delivery.
export const organizationInvitationResendEnabled =
  isOrganizationInvitationResendRouteEnabled(environment);
export const organizationInvitationResendIngressRequired =
  environment.invitationEmailMode === "resend";
export const organizationInvitationResendPublicOrigin = environment.baseUrl;
export const organizationInvitationResendIngressToken =
  environment.invitationResendIngressToken;

if (organizationInvitationResendEnabled && environment.invitationEmailMode === "resend") {
  console.warn(
    "WARNING: organization invitation resend is enabled with process-local quotas/generation receipts. " +
      "Keep exactly one web instance and verify trusted-ingress IP throttling/header injection before accepting traffic. " +
      "Do not scale out until the durable quota/outbox follow-up is complete: https://github.com/armanpreet-singh/feature-flags-platform/issues/155.",
  );
}


export type OrganizationInvitationResendErrorCode =
  | "unauthenticated"
  | "not_authorized"
  | "no_active_organization"
  | "auth_unavailable"
  | "delivery_disabled"
  | "delivery_accepted_unreconciled"
  | "delivery_accepted_not_pending"
  | "resend_capacity"
  | "rate_limited"
  | "not_found"
  | "not_pending"
  | "expired"
  | "delivery_failed";

export class OrganizationInvitationResendError extends Error {
  constructor(
    readonly code: OrganizationInvitationResendErrorCode,
    readonly retryAfterSeconds?: number,
  ) {
    super("The organization invitation could not be resent.");
    this.name = "OrganizationInvitationResendError";
  }
}

const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1_000;
const RESEND_IDEMPOTENCY_WINDOW_MS = 60 * 60 * 1_000;
const acceptedResendGenerations = new Map<
  string,
  { readonly expiresAt: Date; readonly generationAt: number }
>();
const pendingResendGenerationReservations = new Set<string>();

async function assertInvitationCreatePermission(
  requestHeaders: Headers,
  organizationId: string,
  operationName: string,
): Promise<void> {
  try {
    const permission = await resendAuthOperationRunner.run(
      () => auth.api.hasPermission({
        headers: requestHeaders,
        body: {
          organizationId,
          permissions: { invitation: ["create"] },
        },
      }),
      operationName,
    ) as Awaited<ReturnType<typeof auth.api.hasPermission>>;
    if (!permission.success) {
      throw new OrganizationInvitationResendError("not_authorized");
    }
  } catch (error) {
    if (error instanceof OrganizationInvitationResendError) {
      throw error;
    }
    if (error instanceof ResendAuthCapacityError) {
      console.warn("Organization invitation resend auth-operation capacity reached.", {
        ...resendAuthOperationRunner.snapshot(),
      });
      throw new OrganizationInvitationResendError("resend_capacity", 5);
    }
    console.warn("Organization invitation resend permission check failed.", {
      errorName: error instanceof Error ? error.name : "unknown",
    });
    throw new OrganizationInvitationResendError("auth_unavailable");
  }
}

const MAX_ACCEPTED_RESEND_GENERATIONS = 10_000;
const ACCEPTED_RESEND_PRELOCK_PRUNE_INTERVAL_MS = 5_000;
let lastAcceptedResendPrelockPruneAt = 0;

function pruneAcceptedResendGenerations(
  now: number,
  maxEntriesToInspect = Number.POSITIVE_INFINITY,
): void {
  let inspected = 0;
  // Map insertion order is not generation order because reconciliation can
  // update older digests after newer ones. Inspect each selected entry rather
  // than assuming expired receipts form a prefix.
  for (const [key, value] of acceptedResendGenerations) {
    if (now - value.generationAt >= RESEND_IDEMPOTENCY_WINDOW_MS) {
      acceptedResendGenerations.delete(key);
    }
    inspected += 1;
    if (inspected >= maxEntriesToInspect) break;
  }
}

export async function resendPendingOrganizationInvitation(
  requestHeaders: Headers,
  invitationId: string,
): Promise<{ expiresAt: Date; resent: boolean }> {
  if (!organizationInvitationResendEnabled) {
    throw new OrganizationInvitationResendError("delivery_disabled");
  }

  // Expired quota-map cleanup is performed before any invitation row lock.
  pruneOrganizationInvitationResendLimitWindows();

  let session: Awaited<ReturnType<typeof auth.api.getSession>>;
  try {
    session = await resendAuthOperationRunner.run(
      () => auth.api.getSession({ headers: requestHeaders }),
      "session lookup",
    ) as Awaited<ReturnType<typeof auth.api.getSession>>;
  } catch (error) {
    if (error instanceof ResendAuthCapacityError) {
      console.warn("Organization invitation resend auth-operation capacity reached.", {
        ...resendAuthOperationRunner.snapshot(),
      });
      throw new OrganizationInvitationResendError("resend_capacity", 5);
    }
    console.warn("Organization invitation resend session check failed.", {
      errorName: error instanceof Error ? error.name : "unknown",
    });
    throw new OrganizationInvitationResendError("auth_unavailable");
  }
  if (!session) {
    throw new OrganizationInvitationResendError("unauthenticated");
  }

  const organizationId = session.session.activeOrganizationId;
  if (!organizationId) {
    throw new OrganizationInvitationResendError("no_active_organization");
  }

  const requestBudget = consumeOrganizationInvitationResendRequestSlot(session.user.id);
  if (!requestBudget.allowed) {
    if (requestBudget.reason === "capacity") {
      console.warn("Organization invitation resend request-quota subject capacity reached.");
    }
    throw new OrganizationInvitationResendError(
      "rate_limited",
      requestBudget.retryAfterSeconds,
    );
  }

  // Authorize before looking up the invitation so a caller without
  // invitation:create cannot distinguish pending, canceled, accepted or
  // missing invitation IDs.
  await assertInvitationCreatePermission(
    requestHeaders,
    organizationId,
    "pre-lock permission check",
  );

  // Receipt cleanup can scan up to 10,000 entries. Do it on the main pool
  // before checking out a resend client or acquiring an invitation row lock.
  if (
    acceptedResendGenerations.size + pendingResendGenerationReservations.size >=
      Math.floor(MAX_ACCEPTED_RESEND_GENERATIONS * 0.75) &&
    performance.now() - lastAcceptedResendPrelockPruneAt >= ACCEPTED_RESEND_PRELOCK_PRUNE_INTERVAL_MS
  ) {
    lastAcceptedResendPrelockPruneAt = performance.now();
    try {
      // Keep resend maintenance isolated from sign-in/session work on the
      // shared Better Auth pool. The resend pool bounds this query at 5s.
      const pruneClockResult = await getInvitationResendPool().query<{ nowAt: Date }>(
        "SELECT clock_timestamp() AS \"nowAt\"",
      );
      const pruneClock = pruneClockResult.rows[0];
      if (!pruneClock) {
        throw new Error("The database clock could not be read for resend receipt cleanup.");
      }
      pruneAcceptedResendGenerations(pruneClock.nowAt.getTime());
    } catch (error) {
      console.warn("Organization invitation resend receipt cleanup failed; the bounded in-lock capacity check remains active.", {
        errorName: error instanceof Error ? error.name : "unknown",
        errorCode:
          typeof error === "object" && error !== null && "code" in error
            ? String((error as { code?: unknown }).code ?? "unknown")
            : "unknown",
      });
      // Pruning is optional maintenance. Continue to the bounded in-lock
      // capacity check; a full map still fails closed before provider I/O.
    }
  }

  const client = await getInvitationResendPool().connect().catch((error: unknown) => {
    // The pool's configured 5s acquisition deadline bounds this operation.
    // Treat every acquisition failure as a retryable resend-capacity outcome;
    // do not depend on driver-specific error message text.
    console.warn("Organization invitation resend pool acquisition unavailable.", {
      errorName: error instanceof Error ? error.name : "unknown",
    });
    throw new OrganizationInvitationResendError("resend_capacity", 5);
  });
  let transactionOpen = false;
  let providerAccepted = false;
  let committedExpiry: Date | null = null;
  let committedGenerationDigest: string | null = null;
  let committedGenerationAt: number | null = null;
  let reservedGenerationDigest: string | null = null;
  let releaseError: Error | undefined;
  let invitationRowLockAcquiredAt: number | null = null;
  let invitationRowLockWaitMs = 0;
  let providerCallDurationMs = 0;

  let beginAttempted = false;
  let beginSucceeded = false;

  try {
    beginAttempted = true;
    await client.query("BEGIN");
    beginSucceeded = true;
    transactionOpen = true;
    // This transaction deliberately protects the invitation against a
    // concurrent cancellation/acceptance while the bounded provider request
    // is in flight. It uses an isolated four-connection pool and strict timeouts.
    await client.query(
      "SELECT set_config('lock_timeout', $1, true)",
      [`${RESEND_LOCK_TIMEOUT_MS}ms`],
    );
    await client.query(
      "SELECT set_config('statement_timeout', $1, true)",
      [`${RESEND_STATEMENT_TIMEOUT_MS}ms`],
    );
    await client.query(
      "SELECT set_config('idle_in_transaction_session_timeout', $1, true)",
      [`${RESEND_IDLE_TRANSACTION_TIMEOUT_MS}ms`],
    );

    const invitationLockWaitStartedAt = Date.now();
    const invitationResult = await client.query<{
      id: string;
      email: string;
      role: string | null;
      status: string;
      expiresAt: Date;
      organizationName: string;
      inviterName: string | null;
      inviterEmail: string;
    }>(
      `SELECT
         invitation."id",
         invitation."email",
         invitation."role",
         invitation."status",
         invitation."expiresAt",
         organization."name" AS "organizationName",
         inviter."name" AS "inviterName",
         COALESCE(inviter."email", 'organization administrator') AS "inviterEmail"
       FROM auth.invitation AS invitation
       INNER JOIN auth.organization AS organization
         ON organization."id" = invitation."organizationId"
       LEFT JOIN auth."user" AS inviter
         ON inviter."id" = invitation."inviterId"
       WHERE invitation."id" = $1
         AND invitation."organizationId" = $2
       FOR UPDATE OF invitation`,
      [invitationId, organizationId],
    );
    const invitation = invitationResult.rows[0];
    invitationRowLockWaitMs = Date.now() - invitationLockWaitStartedAt;
    if (!invitation) {
      throw new OrganizationInvitationResendError("not_found");
    }
    invitationRowLockAcquiredAt = Date.now();
    // Re-check immediately after the row lock and before exposing invitation
    // lifecycle state. This closes revocation while waiting for the row lock.
    await assertInvitationCreatePermission(
      requestHeaders,
      organizationId,
      "locked permission re-check",
    );

    if (invitation.status !== "pending") {
      throw new OrganizationInvitationResendError("not_pending");
    }

    const clockResult = await client.query<{
      nowAt: Date;
      generationAt: Date;
    }>(
      `WITH clock AS (
         SELECT clock_timestamp() AS now_at
       )
       SELECT
         now_at AS "nowAt",
         date_bin(
           INTERVAL '1 hour',
           now_at,
           TIMESTAMPTZ '2000-01-01 00:00:00+00'
         ) AS "generationAt"
       FROM clock`,
    );
    const clock = clockResult.rows[0];
    if (!clock) {
      throw new Error("The database clock could not be read.");
    }

    const currentExpiry = new Date(invitation.expiresAt);
    if (Number.isNaN(currentExpiry.getTime())) {
      throw new OrganizationInvitationResendError("expired");
    }

    // The deterministic provider idempotency key is stable across instances
    // within this database-clock hour. A bounded local receipt is a fast path
    // only; never infer a previous send from the expiry value itself.
    const bucketExpiry = new Date(
      clock.generationAt.getTime() + INVITATION_LIFETIME_MS + RESEND_IDEMPOTENCY_WINDOW_MS,
    );
    const nextExpiry = new Date(Math.max(currentExpiry.getTime(), bucketExpiry.getTime()));
    const generationDigest = createHmac("sha256", invitationResendIdempotencySecret)
      .update(organizationId + "|" + invitation.id + "|" + clock.generationAt.toISOString())
      .digest("hex");
    const acceptedInProcess = acceptedResendGenerations.get(generationDigest);
    // A provider-accepted receipt is authoritative for reconciliation even if
    // the original invitation expiry elapsed before its DB update completed.
    // Without a future accepted receipt, an expired invitation cannot start
    // another provider send.
    if (
      currentExpiry.getTime() <= clock.nowAt.getTime() &&
      (!acceptedInProcess || acceptedInProcess.expiresAt.getTime() <= clock.nowAt.getTime())
    ) {
      throw new OrganizationInvitationResendError("expired");
    }
    if (acceptedInProcess) {
      const reconciledExpiry = new Date(
        Math.max(currentExpiry.getTime(), acceptedInProcess.expiresAt.getTime()),
      );
      if (reconciledExpiry.getTime() > currentExpiry.getTime()) {
        const reconcileExpiryUpdate = await client.query(
          `UPDATE auth.invitation
           SET "expiresAt" = GREATEST("expiresAt", $3)
           WHERE "id" = $1
             AND "organizationId" = $2
             AND "status" = 'pending'`,
          [invitation.id, organizationId, reconciledExpiry],
        );
        if ((reconcileExpiryUpdate.rowCount ?? 0) !== 1) {
          throw new Error("The accepted resend receipt could not be persisted.");
        }
      }
      await client.query("COMMIT");
      transactionOpen = false;
      return { expiresAt: reconciledExpiry, resent: false };
    }

    // Never evict a receipt from the active idempotency window: losing one
    // would permit a duplicate send for long-expiry invitations. Fail closed
    // until old receipts age out instead of weakening duplicate suppression.
    if (
      acceptedResendGenerations.size + pendingResendGenerationReservations.size >=
      MAX_ACCEPTED_RESEND_GENERATIONS
    ) {
      // Concurrent requests may have filled the map after pre-lock pruning.
      // Bound this in-lock fallback to keep cancel/accept row-lock latency small.
      pruneAcceptedResendGenerations(clock.nowAt.getTime(), 128);
    }
    if (
      acceptedResendGenerations.size + pendingResendGenerationReservations.size >=
      MAX_ACCEPTED_RESEND_GENERATIONS
    ) {
      console.warn("Organization invitation resend generation capacity reached.");
      throw new OrganizationInvitationResendError("resend_capacity");
    }

    if (!tryReserveResendGeneration(
      pendingResendGenerationReservations,
      generationDigest,
      acceptedResendGenerations.size,
      MAX_ACCEPTED_RESEND_GENERATIONS,
    )) {
      console.warn("Organization invitation resend generation reservation capacity reached.");
      throw new OrganizationInvitationResendError("resend_capacity");
    }
    reservedGenerationDigest = generationDigest;

    const resendBudget = consumeOrganizationInvitationResendSlot(session.user.id);
    if (!resendBudget.allowed) {
      if (resendBudget.reason === "capacity") {
        console.warn("Organization invitation resend provider-quota subject capacity reached.");
      }
      releaseResendGenerationReservation(
        pendingResendGenerationReservations,
        generationDigest,
      );
      reservedGenerationDigest = null;
      throw new OrganizationInvitationResendError(
        "rate_limited",
        resendBudget.retryAfterSeconds,
      );
    }



    const providerCallStartedAt = Date.now();
    try {
      await resendInvitationEmail({
        id: invitation.id,
        email: invitation.email,
        role: invitation.role ?? "member",
        organization: { name: invitation.organizationName },
        invitation: { expiresAt: nextExpiry },
        inviter: {
          user: {
            name: invitation.inviterName,
            email: invitation.inviterEmail,
          },
        },
        idempotencyKey: "organization-invitation-resend/" + generationDigest,
      });
    } catch (error) {
      if (reservedGenerationDigest !== null) {
        releaseResendGenerationReservation(
          pendingResendGenerationReservations,
          reservedGenerationDigest,
        );
        reservedGenerationDigest = null;
      }
      console.warn("Organization invitation resend delivery failed.", {
        errorName: error instanceof Error ? error.name : "unknown",
      });
      throw new OrganizationInvitationResendError("delivery_failed");
    } finally {
      providerCallDurationMs = Date.now() - providerCallStartedAt;
    }
    providerAccepted = true;
    committedExpiry = nextExpiry;
    committedGenerationDigest = generationDigest;
    committedGenerationAt = clock.generationAt.getTime();

    // Convert the reserved in-flight slot to an accepted receipt synchronously
    // before any database write/commit can yield to another request.
    releaseResendGenerationReservation(
      pendingResendGenerationReservations,
      generationDigest,
    );
    reservedGenerationDigest = null;
    acceptedResendGenerations.set(generationDigest, {
      expiresAt: nextExpiry,
      generationAt: clock.generationAt.getTime(),
    });

    const update = await client.query(
      `UPDATE auth.invitation
       SET "expiresAt" = $3
       WHERE "id" = $1
         AND "organizationId" = $2
         AND "status" = 'pending'`,
      [invitation.id, organizationId, nextExpiry],
    );
    if ((update.rowCount ?? 0) !== 1) {
      const currentState = await client.query<{ status: string }>(
        `SELECT "status"
         FROM auth.invitation
         WHERE "id" = $1 AND "organizationId" = $2`,
        [invitation.id, organizationId],
      );
      if (currentState.rows[0]?.status !== "pending") {
        acceptedResendGenerations.set(generationDigest, {
          expiresAt: nextExpiry,
          generationAt: clock.generationAt.getTime(),
        });
        throw new OrganizationInvitationResendError("delivery_accepted_not_pending");
      }
      throw new Error("The invitation expiry update did not affect the pending row.");
    }

    // Publish the in-process receipt before COMMIT releases the row lock.
    // A concurrent request then sees the accepted generation after it acquires
    // the lock. If COMMIT fails, keep the receipt for the reconciliation path.
    acceptedResendGenerations.set(generationDigest, {
      expiresAt: nextExpiry,
      generationAt: clock.generationAt.getTime(),
    });
    await client.query("COMMIT");
    transactionOpen = false;
    // The next request performs capacity-pressure pruning with a fresh database
    // clock before it takes the invitation lock.
    return { expiresAt: nextExpiry, resent: true };
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        releaseError = rollbackError instanceof Error
          ? rollbackError
          : new Error("Invitation resend transaction rollback failed.");
      }
    } else if (beginAttempted && !beginSucceeded) {
      // A failed BEGIN may reflect a transport error; do not return a connection
      // with unknown transaction state to the reusable pool.
      releaseError = error instanceof Error
        ? error
        : new Error("Invitation resend transaction could not be started.");
    }

    // If the provider accepted the email but the commit response was lost,
    // make one idempotent expiry reconciliation attempt on the isolated resend
    // pool. Reuse the rolled-back client when it is healthy; never consume
    // shared sign-in/session pool capacity during recovery.
    if (
      error instanceof OrganizationInvitationResendError &&
      error.code === "delivery_accepted_not_pending"
    ) {
      throw error;
    }

    if (
      providerAccepted &&
      committedExpiry &&
      committedGenerationDigest !== null &&
      committedGenerationAt !== null
    ) {
      let reconciliationClient: PoolClient | null = null;
      let reconciliationTransactionOpen = false;
      let reconciliationBeginAttempted = false;
      let reconciliationBeginSucceeded = false;
      let reconciliationReleaseError: Error | undefined;
      let reconciliationLifecycleError: OrganizationInvitationResendError | null = null;
      try {
        // Reuse the isolated resend client after a successful rollback. If
        // rollback failed, acquire a fresh connection from the resend-only pool;
        // never consume shared sign-in/session pool capacity during recovery.
        reconciliationClient = releaseError
          ? await getInvitationResendPool().connect()
          : client;
        reconciliationBeginAttempted = true;
        await reconciliationClient.query("BEGIN");
        reconciliationBeginSucceeded = true;
        reconciliationTransactionOpen = true;
        await reconciliationClient.query(
          "SELECT set_config('statement_timeout', $1, true)",
          ["2s"],
        );
        const reconciliation = await reconciliationClient.query(
          `UPDATE auth.invitation
           SET "expiresAt" = GREATEST("expiresAt", $3)
           WHERE "id" = $1
             AND "organizationId" = $2
             AND "status" = 'pending'`,
          [invitationId, organizationId, committedExpiry],
        );
        let noLongerPending = false;
        if ((reconciliation.rowCount ?? 0) !== 1) {
          // Capture the lifecycle state under the same reconciliation
          // transaction before commit; do not race a concurrent cancel/accept
          // with a post-commit status read.
          const currentState = await reconciliationClient.query<{ status: string }>(
            `SELECT "status"
             FROM auth.invitation
             WHERE "id" = $1 AND "organizationId" = $2
             FOR UPDATE`,
            [invitationId, organizationId],
          );
          noLongerPending = currentState.rows[0]?.status !== "pending";
        }
        // Provider acceptance is durable at the provider even if either
        // database transaction fails. Publish the receipt before COMMIT
        // releases the reconciliation row lock so same-hour retries do not
        // call the provider again.
        acceptedResendGenerations.set(committedGenerationDigest, {
          expiresAt: committedExpiry,
          generationAt: committedGenerationAt,
        });
        await reconciliationClient.query("COMMIT");
        reconciliationTransactionOpen = false;
        if ((reconciliation.rowCount ?? 0) === 1) {
          console.warn("Organization invitation resend expiry was reconciled after commit failure.");
          return { expiresAt: committedExpiry, resent: true };
        }
        if (noLongerPending) {
          reconciliationLifecycleError =
            new OrganizationInvitationResendError("delivery_accepted_not_pending");
        }
      } catch (reconciliationError) {
        if (reconciliationTransactionOpen && reconciliationClient) {
          try {
            await reconciliationClient.query("ROLLBACK");
          } catch (rollbackError) {
            reconciliationReleaseError = rollbackError instanceof Error
              ? rollbackError
              : new Error("Invitation expiry reconciliation rollback failed.");
          }
        } else if (reconciliationBeginAttempted && !reconciliationBeginSucceeded) {
          reconciliationReleaseError = reconciliationError instanceof Error
            ? reconciliationError
            : new Error("Invitation expiry reconciliation could not be started.");
        }
        if (reconciliationClient === client) {
          releaseError ??= reconciliationReleaseError;
        }
        console.warn("Organization invitation resend expiry reconciliation failed.", {
          errorName: reconciliationError instanceof Error
            ? reconciliationError.name
            : "unknown",
          errorCode:
            typeof reconciliationError === "object" &&
            reconciliationError !== null &&
            "code" in reconciliationError
              ? String((reconciliationError as { code?: unknown }).code ?? "unknown")
              : "unknown",
        });
      } finally {
        if (reconciliationClient && reconciliationClient !== client) {
          reconciliationClient.release(reconciliationReleaseError);
        }
      }
      if (reconciliationLifecycleError) {
        throw reconciliationLifecycleError;
      }
      throw new OrganizationInvitationResendError("delivery_accepted_unreconciled");
    }

    if (error instanceof OrganizationInvitationResendError) {
      throw error;
    }
    const postgresErrorCode =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: unknown }).code
        : undefined;
    if (
      postgresErrorCode === "55P03" ||
      postgresErrorCode === "57014" ||
      postgresErrorCode === "53300"
    ) {
      console.warn("Organization invitation resend database capacity limit reached.", {
        errorCode: postgresErrorCode,
      });
      throw new OrganizationInvitationResendError("resend_capacity", 5);
    }
    console.warn("Organization invitation resend transaction failed.", {
      errorName: error instanceof Error ? error.name : "unknown",
      errorCode: typeof postgresErrorCode === "string" ? postgresErrorCode : "unknown",
    });
    if (error instanceof Error) {
      releaseError ??= error;
    } else {
      releaseError ??= new Error("Organization invitation resend failed.");
    }
    throw new Error("Organization invitation resend could not be completed.");
  } finally {
    if (reservedGenerationDigest !== null) {
      releaseResendGenerationReservation(
        pendingResendGenerationReservations,
        reservedGenerationDigest,
      );
    }
    if (invitationRowLockAcquiredAt !== null) {
      const rowLockHeldMs = Date.now() - invitationRowLockAcquiredAt;
      if (invitationRowLockWaitMs >= 500 || rowLockHeldMs >= 3_000) {
        console.warn("Organization invitation resend row-lock latency observed.", {
          rowLockWaitMs: invitationRowLockWaitMs,
          rowLockHeldMs,
          providerCallDurationMs,
        });
      }
    }
    client.release(releaseError);
  }
}

export const auth = betterAuth({
  appName: "Feature Flags Platform",
  baseURL: environment.baseUrl,
  secret: environment.secret,
  trustedOrigins: [environment.baseUrl],
  emailAndPassword: {
    ...emailAndPasswordConfiguration,
    ...passwordResetConfiguration,
    sendResetPassword: async ({ user, url, token }) => {
      // Do not await provider I/O: account existence must not affect the
      // request response timing. Never log provider details, email or tokens.
      void sendPasswordResetEmail({
        user: { id: user.id, email: user.email },
        url,
        token,
      }).catch(() => {
        console.warn("Password reset email delivery failed.");
      });
    },
  },
  emailVerification: {
    ...emailVerificationConfiguration,
    sendVerificationEmail: async ({ user, url, token }) => {
      // Use the same server-side sender for registration and invitation verification.
      // Never expose delivery credentials or verification tokens to the browser.
      await sendVerificationEmail({ user, url, token });
    },
  },
  database: {
    dialect: new PostgresDialect({ pool }),
    type: "postgres",
    // The same explicit schema is used by the Better Auth CLI migrator.
    schemaName: "auth",
  },
  plugins: [
    organization({
      // Organization lifecycle is provisioned by trusted server-side work only.
      allowUserToCreateOrganization: false,
      creatorRole: "owner",
      disableOrganizationDeletion: true,
      invitationExpiresIn: 60 * 60 * 24 * 7,
      requireEmailVerificationOnInvitation: true,
      sendInvitationEmail: async (data) => {
        await sendInvitationEmail(data);
        deliveredInvitationIds.add(data.id);
      },
      organizationHooks: {
        beforeCreateInvitation: async ({ invitation }) => {
          if (invitation.role.trim() !== "member") {
            throw new APIError("FORBIDDEN", {
              message: "Only member invitations are supported.",
            });
          }
        },
        beforeAcceptInvitation: async ({ user }) => {
          if (!user.emailVerified) {
            throw new APIError("FORBIDDEN", {
              message: "Verify your email address before accepting an invitation.",
            });
          }
        },
        afterCreateInvitation: async ({ invitation }) => {
          // Better Auth v1.7.25 catches sender callback errors. This awaited
          // hook makes the request fail unless delivery completed in this
          // process; the sender compensates by canceling failed deliveries.
          if (!deliveredInvitationIds.delete(invitation.id)) {
            throw new APIError("INTERNAL_SERVER_ERROR", {
              message: "Invitation delivery did not complete.",
            });
          }
        },
      },
    }),
    jwt({
      jwks: {
        keyPairConfig: { alg: "EdDSA" },
      },
      jwt: {
        issuer: environment.baseUrl,
        audience: environment.jwtAudience,
        expirationTime: MANAGEMENT_JWT_MAX_AGE,
        // Keep API tokens to standard JWT claims; the default user object is intentionally excluded.
        definePayload: () => ({}),
      },
    }),
  ],
});
