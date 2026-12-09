import { MANAGEMENT_JWT_MAX_AGE } from "@feature-flags/contracts/auth";
import { APIError } from "better-auth/api";
import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { PostgresDialect } from "kysely";
import { Pool } from "pg";

import { loadBetterAuthEnvironment } from "./auth-environment";
import { resolveOrganizationInvitationPermissions } from "./organization-invitation-permissions.mjs";
import { emailAndPasswordConfiguration, emailVerificationConfiguration, passwordResetConfiguration } from "./auth-methods";
import {
  createOrganizationInvitationEmailSender,
  createVerificationEmailSender,
} from "./organization-invitation-email";
import { createPasswordResetEmailSender } from "./password-reset-email";

const environment = loadBetterAuthEnvironment();

const deliveredInvitationIds = new Set<string>();

const pool = new Pool({
  connectionString: environment.databaseUrl,
  max: 10,
  connectionTimeoutMillis: 5_000,
  idleTimeoutMillis: 30_000,
});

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

export interface PendingOrganizationInvitationManagerData {
  canList: boolean;
  canCancel: boolean;
  invitations: PendingOrganizationInvitationRecord[];
}

/**
 * Check permissions inside the data-access boundary before reading invitation
 * email addresses. Listing requires invitation:create; cancellation is separate.
 */
export async function getPendingOrganizationInvitationManagerData(
  requestHeaders: Headers,
  organizationId: string,
): Promise<PendingOrganizationInvitationManagerData> {
  const [listPermission, cancelPermission] = await Promise.all([
    auth.api.hasPermission({
      headers: requestHeaders,
      body: {
        organizationId,
        permissions: { invitation: ["create"] },
      },
    }),
    auth.api.hasPermission({
      headers: requestHeaders,
      body: {
        organizationId,
        permissions: { invitation: ["cancel"] },
      },
    }),
  ]);

  const permissions = resolveOrganizationInvitationPermissions({
    canCreate: listPermission.success,
    canCancel: cancelPermission.success,
  });

  if (!permissions.canList) {
    return { ...permissions, invitations: [] };
  }

  // Better Auth 1.7.25's listInvitations endpoint has no pagination.
  // Bound the query before rows are materialized in application memory.
  const result = await pool.query<PendingOrganizationInvitationRecord>(
    `SELECT "id", "email", "role", "expiresAt"
     FROM auth.invitation
     WHERE "organizationId" = $1 AND "status" = 'pending'
     ORDER BY "createdAt" DESC, "id" DESC
     LIMIT 101`,
    [organizationId],
  );

  return { ...permissions, invitations: result.rows };
}

