import { createHmac, hkdfSync } from "node:crypto";

import { MANAGEMENT_JWT_MAX_AGE } from "@feature-flags/contracts/auth";
import { APIError } from "better-auth/api";
import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { PostgresDialect } from "kysely";
import { Pool } from "pg";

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
  createOrganizationInvitationResendStore,
} from "./organization-invitation-resend-store.mjs";
import {
  createBetterAuthInvitationPermissionChecker,
  createPendingOrganizationInvitationManagerService,
} from "./pending-organization-invitation-manager.mjs";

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

function getInvitationResendPoolSnapshot() {
  const pool = getInvitationResendPool();
  return { totalCount: pool.totalCount, idleCount: pool.idleCount, waitingCount: pool.waitingCount };
}

let invitationResendStore: ReturnType<typeof createOrganizationInvitationResendStore> | null = null;
function getInvitationResendStore() {
  invitationResendStore ??= createOrganizationInvitationResendStore(
    getInvitationResendPool(),
    { subjectHashSecret: environment.secret },
  );
  return invitationResendStore;
}

export interface PendingOrganizationInvitationRecord {
  id: string;
  email: string | null;
  role: string | null;
  expiresAt: Date;
}

// Keep the raw email-bearing query private. The exported manager service below
// verifies active-organization invitation:create permission before it can run.
async function queryPendingOrganizationInvitations(
  organizationId: string,
  { includeEmail }: { includeEmail: boolean },
): Promise<PendingOrganizationInvitationRecord[]> {
  // Keep SQL projections static: cancel-only roles receive no recipient address.
  const emailColumn = includeEmail ? '"email"' : 'NULL::text AS "email"';
  const result = await pool.query<PendingOrganizationInvitationRecord>(
    `SELECT "id", ${emailColumn}, "role", "expiresAt"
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
    "WARNING: organization invitation resend uses shared PostgreSQL quotas and durable outbox claims. " +
      "Keep the single-instance deployment gate and verify trusted-ingress IP throttling/header injection before accepting traffic. " +
      "Do not scale out until multi-process verification and deployment gates are accepted: https://github.com/armanpreet-singh/feature-flags-platform/issues/155.",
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

const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1_000;
const RESEND_IDEMPOTENCY_WINDOW_MS = 60 * 60 * 1_000;

function requireValidInvitationResendExpiry(value: Date | undefined): Date {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new OrganizationInvitationResendError("delivery_accepted_unreconciled");
  }
  return value;
}

export async function resendPendingOrganizationInvitation(
  requestHeaders: Headers,
  invitationId: string,
): Promise<{ expiresAt: Date; resent: boolean }> {
  if (!organizationInvitationResendEnabled) {
    throw new OrganizationInvitationResendError("delivery_disabled");
  }
  const resendStore = getInvitationResendStore();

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

  const requestBudget = await resendStore.consumeQuota(
    session.user.id,
    "request",
    60,
  ).catch((error) => {
    console.warn("Organization invitation resend shared request quota unavailable.", {
      errorName: error instanceof Error ? error.name : "unknown",
      resendPool: getInvitationResendPoolSnapshot(),
    });
    throw new OrganizationInvitationResendError("resend_capacity", 5);
  });
  if (!requestBudget.allowed) {
    console.warn("Organization invitation resend shared request quota reached.", {
      deniedCount: requestBudget.deniedCount,
      retryAfterSeconds: requestBudget.retryAfterSeconds,
    });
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
    "pre-claim permission check",
  );

  const invitationResult = await getInvitationResendPool().query<{
    id: string;
    email: string;
    role: string | null;
    status: string;
    expiresAt: Date;
    organizationName: string;
    inviterName: string | null;
    inviterEmail: string;
    nowAt: Date;
    generationAt: Date;
  }>(
    `WITH clock AS (
       SELECT clock_timestamp() AS now_at
     )
     SELECT
       invitation."id",
       invitation."email",
       invitation."role",
       invitation."status",
       invitation."expiresAt",
       organization."name" AS "organizationName",
       inviter."name" AS "inviterName",
       COALESCE(inviter."email", 'organization administrator') AS "inviterEmail",
       clock.now_at AS "nowAt",
       date_bin(
         INTERVAL '1 hour',
         clock.now_at,
         TIMESTAMPTZ '2000-01-01 00:00:00+00'
       ) AS "generationAt"
     FROM auth.invitation AS invitation
     INNER JOIN auth.organization AS organization
       ON organization."id" = invitation."organizationId"
     LEFT JOIN auth."user" AS inviter
       ON inviter."id" = invitation."inviterId"
     CROSS JOIN clock
     WHERE invitation."id" = $1
       AND invitation."organizationId" = $2
     LIMIT 1`,
    [invitationId, organizationId],
  );
  const invitation = invitationResult.rows[0];
  if (!invitation) {
    throw new OrganizationInvitationResendError("not_found");
  }

  if (invitation.status !== "pending") {
    throw new OrganizationInvitationResendError("not_pending");
  }
  const currentExpiry = new Date(invitation.expiresAt);
  const nowAt = new Date(invitation.nowAt);
  const generationAt = new Date(invitation.generationAt);
  if (
    Number.isNaN(currentExpiry.getTime()) ||
    Number.isNaN(nowAt.getTime()) ||
    Number.isNaN(generationAt.getTime())
  ) {
    throw new OrganizationInvitationResendError("expired");
  }
  const invitationAlreadyExpired = currentExpiry.getTime() <= nowAt.getTime();

  // The durable store re-checks permission while holding the invitation
  // row in a short transaction, then commits the claim before provider I/O.

  const bucketExpiry = new Date(
    generationAt.getTime() + INVITATION_LIFETIME_MS + RESEND_IDEMPOTENCY_WINDOW_MS,
  );
  const nextExpiry = new Date(Math.max(currentExpiry.getTime(), bucketExpiry.getTime()));
  const generationDigest = createHmac("sha256", invitationResendIdempotencySecret)
    .update(organizationId + "|" + invitation.id + "|" + generationAt.toISOString())
    .digest("hex");

  let claim: Awaited<ReturnType<typeof resendStore.claimGeneration>>;
  try {
    claim = await resendStore.claimGeneration({
      organizationId,
      invitationId: invitation.id,
      generationAt,
      generationDigest,
      requesterId: session.user.id,
      nextExpiresAt: nextExpiry,
      authorize: () => assertInvitationCreatePermission(
        requestHeaders,
        organizationId,
        "locked permission check",
      ),
      allowCreate: !invitationAlreadyExpired,
    });
  } catch (error) {
    if (error instanceof OrganizationInvitationResendError) {
      throw error;
    }
    console.warn("Organization invitation resend durable claim unavailable.", {
      errorName: error instanceof Error ? error.name : "unknown",
      resendPool: getInvitationResendPoolSnapshot(),
    });
    throw new OrganizationInvitationResendError("resend_capacity", 5);
  }

  if (claim.kind === "expired") {
    throw new OrganizationInvitationResendError("expired");
  }
  if (claim.kind === "failed") {
    throw new OrganizationInvitationResendError("delivery_failed");
  }
  if (claim.kind === "not_found") {
    throw new OrganizationInvitationResendError("not_found");
  }
  if (claim.kind === "not_pending") {
    throw new OrganizationInvitationResendError("not_pending");
  }
  if (claim.kind === "completed") {
    return {
      expiresAt: requireValidInvitationResendExpiry(claim.expiresAt),
      resent: false,
    };
  }
  if (claim.kind === "accepted") {
    try {
      const reconciled = await resendStore.completeAcceptedGeneration({
        organizationId,
        invitationId: invitation.id,
        outboxId: claim.outboxId,
      });
      if (reconciled.kind === "not_pending") {
        throw new OrganizationInvitationResendError("delivery_accepted_not_pending");
      }
      return {
        expiresAt: requireValidInvitationResendExpiry(reconciled.expiresAt),
        resent: false,
      };
    } catch (error) {
      if (error instanceof OrganizationInvitationResendError) throw error;
      console.warn("Accepted invitation resend outbox reconciliation failed.", {
        errorName: error instanceof Error ? error.name : "unknown",
      });
      throw new OrganizationInvitationResendError("delivery_accepted_unreconciled");
    }
  }
  if (claim.kind === "not_pending") {
    throw new OrganizationInvitationResendError("not_pending");
  }
  if (claim.kind === "busy") {
    throw new OrganizationInvitationResendError("resend_capacity", claim.retryAfterSeconds);
  }

  // Reclaimed rows may belong to an earlier hour. Preserve their original
  // generation and expiry so provider retries remain idempotent across process
  // restarts and hour-boundary transitions.
  const claimedGenerationDigest = claim.generationDigest ?? generationDigest;
  const claimedNextExpiry = claim.nextExpiresAt ?? nextExpiry;

  // A cancellation/acceptance may race the claim insert. The migration trigger
  // marks known claims inactive; this read closes the gap where lifecycle
  // mutation committed just before the outbox row was inserted.
  try {
    await assertInvitationCreatePermission(
      requestHeaders,
      organizationId,
      "post-claim permission re-check",
    );
  } catch (error) {
    await resendStore.markRetryable({
      outboxId: claim.outboxId,
      leaseToken: claim.leaseToken,
      failureCode: "authorization_revoked",
    }).catch(() => undefined);
    throw error;
  }
  const stillPending = await getInvitationResendPool().query<{ status: string }>(
    `SELECT "status"
     FROM auth.invitation
     WHERE "id" = $1 AND "organizationId" = $2`,
    [invitation.id, organizationId],
  );
  if (stillPending.rows[0]?.status !== "pending") {
    await resendStore.markRetryable({
      outboxId: claim.outboxId,
      leaseToken: claim.leaseToken,
      failureCode: "invitation_not_pending",
    }).catch(() => undefined);
    throw new OrganizationInvitationResendError("not_pending");
  }

  const providerBudget = await resendStore.consumeQuota(
    session.user.id,
    "provider",
    10,
  ).catch(async (error) => {
    await resendStore.markRetryable({
      outboxId: claim.outboxId,
      leaseToken: claim.leaseToken,
      failureCode: "quota_store_unavailable",
    }).catch(() => undefined);
    console.warn("Organization invitation resend shared provider quota unavailable.", {
      errorName: error instanceof Error ? error.name : "unknown",
      resendPool: getInvitationResendPoolSnapshot(),
    });
    throw new OrganizationInvitationResendError("resend_capacity", 5);
  });
  if (!providerBudget.allowed) {
    console.warn("Organization invitation resend shared provider quota reached.", {
      deniedCount: providerBudget.deniedCount,
      retryAfterSeconds: providerBudget.retryAfterSeconds,
    });
    await resendStore.markRetryable({
      outboxId: claim.outboxId,
      leaseToken: claim.leaseToken,
      failureCode: "provider_quota",
    }).catch(() => undefined);
    throw new OrganizationInvitationResendError(
      "rate_limited",
      providerBudget.retryAfterSeconds,
    );
  }

  const providerCallStartedAt = Date.now();
  try {
    // The durable claim transaction has committed. The provider request is
    // deliberately outside every invitation-row transaction, so cancel and
    // accept operations are not blocked by network latency.
    await resendInvitationEmail({
      id: invitation.id,
      email: invitation.email,
      role: invitation.role ?? "member",
      organization: { name: invitation.organizationName },
      invitation: { expiresAt: claimedNextExpiry },
      inviter: {
        user: {
          name: invitation.inviterName,
          email: invitation.inviterEmail,
        },
      },
      idempotencyKey: "organization-invitation-resend/" + claimedGenerationDigest,
    });
  } catch (error) {
    await resendStore.markRetryable({
      outboxId: claim.outboxId,
      leaseToken: claim.leaseToken,
      failureCode: "provider_error",
    }).catch((storeError) => {
      console.warn("Failed to mark invitation resend claim retryable.", {
        errorName: storeError instanceof Error ? storeError.name : "unknown",
      });
    });
    console.warn("Organization invitation resend delivery failed.", {
      errorName: error instanceof Error ? error.name : "unknown",
      providerCallDurationMs: Date.now() - providerCallStartedAt,
    });
    throw new OrganizationInvitationResendError("delivery_failed");
  }

  let acceptedState: Awaited<ReturnType<typeof resendStore.markProviderAccepted>>;
  try {
    acceptedState = await resendStore.markProviderAccepted({
      outboxId: claim.outboxId,
      leaseToken: claim.leaseToken,
    });
  } catch (error) {
    console.warn("Provider accepted invitation resend but durable acceptance could not be recorded.", {
      errorName: error instanceof Error ? error.name : "unknown",
      providerCallDurationMs: Date.now() - providerCallStartedAt,
    });
    throw new OrganizationInvitationResendError("delivery_accepted_unreconciled");
  }
  if (acceptedState === "accepted_not_pending") {
    throw new OrganizationInvitationResendError("delivery_accepted_not_pending");
  }
  if (acceptedState !== "provider_accepted") {
    throw new OrganizationInvitationResendError("delivery_accepted_unreconciled");
  }

  try {
    let completed: Awaited<ReturnType<typeof resendStore.completeAcceptedGeneration>>;
    try {
      completed = await resendStore.completeAcceptedGeneration({
        organizationId,
        invitationId: invitation.id,
        outboxId: claim.outboxId,
      });
    } catch (firstReconciliationError) {
      // Provider acceptance is already durable. Retry only the short database
      // reconciliation transaction once; never call the email provider again.
      // This recovers transient/one-off commit failures while preserving the
      // accepted outbox receipt if the database remains unavailable.
      console.warn("Provider-accepted invitation resend reconciliation failed once; retrying the database transaction.", {
        errorName: firstReconciliationError instanceof Error
          ? firstReconciliationError.name
          : "unknown",
      });
      completed = await resendStore.completeAcceptedGeneration({
        organizationId,
        invitationId: invitation.id,
        outboxId: claim.outboxId,
      });
    }
    if (completed.kind === "not_pending") {
      throw new OrganizationInvitationResendError("delivery_accepted_not_pending");
    }
    console.info("Organization invitation resend outbox completed.", {
      providerCallDurationMs: Date.now() - providerCallStartedAt,
    });
    return {
      expiresAt: requireValidInvitationResendExpiry(completed.expiresAt),
      resent: true,
    };
  } catch (error) {
    if (error instanceof OrganizationInvitationResendError) throw error;
    console.warn("Provider-accepted invitation resend awaits durable expiry reconciliation.", {
      errorName: error instanceof Error ? error.name : "unknown",
      providerCallDurationMs: Date.now() - providerCallStartedAt,
    });
    throw new OrganizationInvitationResendError("delivery_accepted_unreconciled");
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

const pendingOrganizationInvitationManagerService =
  createPendingOrganizationInvitationManagerService({
    hasPermission: createBetterAuthInvitationPermissionChecker({
      hasPermission: (input) => auth.api.hasPermission(input),
    }),
    query: queryPendingOrganizationInvitations,
  });

// This exported entry point checks permissions before retrieving any invitation
// rows. Permission-only callers can use the internal service's getPermissions()
// without fetching recipient data.
export async function getPendingOrganizationInvitationManagerData(
  requestHeaders: Headers,
  organizationId: string,
) {
  return pendingOrganizationInvitationManagerService.getData(requestHeaders, organizationId);
}
