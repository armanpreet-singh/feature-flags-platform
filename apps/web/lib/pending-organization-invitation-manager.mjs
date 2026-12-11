import { resolveOrganizationInvitationPermissions } from "./organization-invitation-permissions.mjs";

/**
 * @typedef {"create" | "cancel"} OrganizationInvitationPermission
 *
 * @typedef {{
 *   canList: boolean,
 *   canCancel: boolean,
 *   invitations: Array<{ id: string, email: string, role: string | null, expiresAt: Date }>
 * }} PendingInvitationManagerResult
 */

/**
 * Keep permission checks inside the invitation data-access boundary.
 * A cancel-only role is intentionally not given a list-only UI because listing
 * necessarily discloses invitee email addresses.
 *
 * @param {{
 *   hasPermission: (
 *     requestHeaders: Headers,
 *     organizationId: string,
 *     permission: OrganizationInvitationPermission
 *   ) => Promise<boolean>,
 *   query: (organizationId: string) => Promise<Array<{ id: string, email: string, role: string | null, expiresAt: Date }>>
 * }} dependencies
 * @returns {(requestHeaders: Headers, organizationId: string) => Promise<PendingInvitationManagerResult>}
 */
export function createPendingOrganizationInvitationManagerService({ hasPermission, query }) {
  return async (requestHeaders, organizationId) => {
    const [canCreate, canCancel] = await Promise.all([
      hasPermission(requestHeaders, organizationId, "create"),
      hasPermission(requestHeaders, organizationId, "cancel"),
    ]);

    const permissions = resolveOrganizationInvitationPermissions({
      canCreate,
      canCancel,
    });

    if (!permissions.canList) {
      return { ...permissions, invitations: [] };
    }

    return {
      ...permissions,
      invitations: await query(organizationId),
    };
  };
}
