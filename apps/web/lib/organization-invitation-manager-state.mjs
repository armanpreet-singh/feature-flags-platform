export function mergePendingOrganizationInvitations({
  initialInvitations,
  locallyCancelledInvitationIds,
  locallyResentInvitationExpiries,
  hasMore,
  now = Date.now(),
}) {
  // Treat incoming Maps/Sets as immutable inputs. Returning a new Map avoids
  // side effects during React StrictMode re-renders and interrupted renders.
  const nextLocalExpiries = new Map(locallyResentInvitationExpiries);
  const incomingIds = new Set(initialInvitations.map((invitation) => invitation.id));

  for (const [invitationId, localExpiry] of nextLocalExpiries) {
    const expiryTime = new Date(localExpiry).getTime();
    const expiryPassed = Number.isNaN(expiryTime) || expiryTime <= now;
    if ((!hasMore && !incomingIds.has(invitationId)) || expiryPassed) {
      nextLocalExpiries.delete(invitationId);
    }
  }

  const invitations = initialInvitations
    .filter((invitation) => !locallyCancelledInvitationIds.has(invitation.id))
    .map((invitation) => {
      const locallyResentExpiry = nextLocalExpiries.get(invitation.id);
      if (!locallyResentExpiry) {
        return invitation;
      }
      const serverExpiryTime = new Date(invitation.expiresAt).getTime();
      const localExpiryTime = new Date(locallyResentExpiry).getTime();
      if (Number.isFinite(serverExpiryTime) && localExpiryTime <= serverExpiryTime) {
        // The server is canonical. A stale local receipt must never regress a
        // newer expiry returned by another admin or a later server refresh.
        nextLocalExpiries.delete(invitation.id);
        return invitation;
      }
      return {
        ...invitation,
        expiresAt: locallyResentExpiry,
        expired: false,
      };
    });

  return {
    invitations,
    locallyResentInvitationExpiries: nextLocalExpiries,
  };
}

export function tryAcquireInvitationMutation(mutationRef) {
  if (mutationRef.current) return false;
  mutationRef.current = true;
  return true;
}

export function releaseInvitationMutation(mutationRef) {
  mutationRef.current = false;
}

export function abortInvitationResendOnUnmount(controllerRef) {
  controllerRef.current?.abort("unmounted");
  controllerRef.current = null;
}
