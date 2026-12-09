/**
 * Resolve which parts of the pending-invitation manager a custom role may use.
 * Listing is available to roles that can create or cancel invitations; the
 * cancellation control itself always requires invitation:cancel.
 *
 * @param {{ canCreate: boolean, canCancel: boolean }} permissions
 */
export function resolveOrganizationInvitationPermissions({ canCreate, canCancel }) {
  return {
    canList: canCreate || canCancel,
    canCancel,
  };
}
