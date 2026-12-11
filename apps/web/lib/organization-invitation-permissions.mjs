/**
 * Resolve which parts of the pending-invitation manager a custom role may use.
 * Invitation rows contain recipient email addresses, so listing requires
 * invitation:create. Cancellation additionally requires invitation:cancel.
 * A cancel-only role cannot see this list until a privacy-safe redacted view
 * exists.
 *
 * @param {{ canCreate: boolean, canCancel: boolean }} permissions
 */
export function resolveOrganizationInvitationPermissions({ canCreate, canCancel }) {
  return {
    canList: canCreate,
    canCancel: canCreate && canCancel,
  };
}
