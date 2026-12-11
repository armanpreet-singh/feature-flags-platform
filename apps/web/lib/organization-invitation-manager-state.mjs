/**
 * Reconcile a server refresh without resurrecting completed cancellations or
 * dropping rows whose cancellation request has not resolved yet.
 *
 * @template {{ id: string }} T
 * @param {readonly T[]} current
 * @param {readonly T[]} incoming
 * @param {ReadonlySet<string>} inFlightIds
 * @param {ReadonlySet<string>} cancelledIds
 * @returns {T[]}
 */
export function reconcilePendingOrganizationInvitations(
  current,
  incoming,
  inFlightIds,
  cancelledIds,
) {
  const next = incoming.filter((invitation) => !cancelledIds.has(invitation.id));
  const nextIds = new Set(next.map((invitation) => invitation.id));

  for (let currentIndex = 0; currentIndex < current.length; currentIndex += 1) {
    const invitation = current[currentIndex];
    if (
      inFlightIds.has(invitation.id) &&
      !nextIds.has(invitation.id) &&
      !cancelledIds.has(invitation.id)
    ) {
      next.splice(Math.min(currentIndex, next.length), 0, invitation);
      nextIds.add(invitation.id);
    }
  }

  return next;
}

/**
 * Keep the overflow sentinel visible while the refreshed server snapshot still
 * reports additional rows, even when a local removal briefly leaves 99 rows.
 *
 * @param {{ hasMore: boolean, visibleCount: number }} input
 * @returns {string | number}
 */
export function getPendingOrganizationInvitationCountLabel({ hasMore, visibleCount }) {
  return hasMore ? "100+" : visibleCount;
}
