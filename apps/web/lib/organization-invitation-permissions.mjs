/**
 * Resolve which parts of the pending-invitation manager a custom role may use.
 * Listing can be granted by either invitation:create or invitation:cancel.
 * Recipient email is returned only to create-capable roles; cancel-only roles
 * receive redacted invitation rows so their existing cancellation capability
 * remains usable without disclosing recipient addresses.
 *
 * @param {{ canCreate: boolean, canCancel: boolean }} permissions
 */
export function resolveOrganizationInvitationPermissions({ canCreate, canCancel }) {
  return {
    canCreate,
    canList: canCreate || canCancel,
    canCancel,
  };
}
