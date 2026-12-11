import { resolveOrganizationInvitationPermissions } from "./organization-invitation-permissions.mjs";

/**
 * @typedef {"create" | "cancel"} OrganizationInvitationPermission
 *
 * @typedef {{
 *   canCreate: boolean,
 *   canList: boolean,
 *   canCancel: boolean
 * }} PendingInvitationManagerPermissions
 *
 * @typedef {{
 *   id: string,
 *   email: string | null,
 *   role: string | null,
 *   expiresAt: Date
 * }} PendingInvitationRow
 */

/**
 * Adapt Better Auth's hasPermission API to the service permission contract.
 * Keeping this adapter independently testable protects the organization and
 * permission mapping used by the email-bearing data-access boundary.
 *
 * @param {{
 *   hasPermission: (input: {
 *     headers: Headers,
 *     body: {
 *       organizationId: string,
 *       permissions: { invitation: Array<OrganizationInvitationPermission> }
 *     }
 *   }) => Promise<{ success: boolean }>
 * }} dependencies
 * @returns {(requestHeaders: Headers, organizationId: string, permission: OrganizationInvitationPermission) => Promise<boolean>}
 */
export function createBetterAuthInvitationPermissionChecker({ hasPermission }) {
  return async (requestHeaders, organizationId, permission) => {
    const result = await hasPermission({
      headers: requestHeaders,
      body: {
        organizationId,
        permissions: { invitation: [permission] },
      },
    });
    return result.success === true;
  };
}

/**
 * Resolve invitation capabilities separately from retrieving invitation rows.
 * Callers that only need permissions can use getPermissions() without loading
 * recipient data. getData() returns email only when invitation:create is held;
 * cancel-only roles receive a redacted row projection that still supports the
 * existing cancellation UI.
 *
 * @param {{
 *   hasPermission: (
 *     requestHeaders: Headers,
 *     organizationId: string,
 *     permission: OrganizationInvitationPermission
 *   ) => Promise<boolean>,
 *   query: (
 *     organizationId: string,
 *     options: { includeEmail: boolean }
 *   ) => Promise<PendingInvitationRow[]>
 * }} dependencies
 */
export function createPendingOrganizationInvitationManagerService({ hasPermission, query }) {
  async function getPermissions(requestHeaders, organizationId) {
    const [canCreate, canCancel] = await Promise.all([
      hasPermission(requestHeaders, organizationId, "create"),
      hasPermission(requestHeaders, organizationId, "cancel"),
    ]);
    return {
      canCreate,
      ...resolveOrganizationInvitationPermissions({ canCreate, canCancel }),
    };
  }

  async function getData(requestHeaders, organizationId) {
    const permissions = await getPermissions(requestHeaders, organizationId);
    if (!permissions.canList) {
      return { ...permissions, invitations: [] };
    }
    return {
      ...permissions,
      invitations: await query(organizationId, {
        includeEmail: permissions.canCreate,
      }),
    };
  }

  return { getPermissions, getData };
}
