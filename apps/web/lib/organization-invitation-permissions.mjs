/**
 * Resolve invitation-manager visibility from the active organization's permissions.
 * Listing exposes invitee email addresses and therefore follows Better Auth's
 * canonical invitation:create permission. Cancellation remains independently gated.
 *
 * @param {{ canCreate: boolean, canCancel: boolean }} permissions
 */
export function resolveOrganizationInvitationPermissions({ canCreate, canCancel }) {
  return {
    canList: canCreate,
    canCancel: canCreate && canCancel,
  };
}
