/**
 * @typedef {{ readonly selectedOrganizationId: string | null }} OrganizationSelectionState
 *
 * @typedef {{
 *   readonly type: "server-organization-changed";
 *   readonly organizationId: string | null;
 * }} ServerOrganizationChangedAction
 *
 * @typedef {{
 *   readonly type: "activation-completed";
 *   readonly organizationId: string;
 *   readonly succeeded: boolean;
 * }} OrganizationActivationCompletedAction
 *
 * @typedef {ServerOrganizationChangedAction | OrganizationActivationCompletedAction} OrganizationSelectionAction
 */

/**
 * Keeps server-rendered tenant context authoritative while allowing a
 * successful client-side activation to update the UI before router.refresh().
 *
 * @param {OrganizationSelectionState} state
 * @param {OrganizationSelectionAction} action
 * @returns {OrganizationSelectionState}
 */
export function organizationSelectionReducer(state, action) {
  switch (action.type) {
    case "server-organization-changed":
      return { selectedOrganizationId: action.organizationId };
    case "activation-completed":
      return action.succeeded
        ? { selectedOrganizationId: action.organizationId }
        : state;
    default:
      return state;
  }
}
