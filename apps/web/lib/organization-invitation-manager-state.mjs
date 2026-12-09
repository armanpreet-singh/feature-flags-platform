export function mergePendingOrganizationInvitations({
  initialInvitations,
  locallyCancelledInvitationIds,
  locallyResentInvitationExpiries,
  hasMore,
  now = Date.now(),
}) {
  const incomingIds = new Set(initialInvitations.map((invitation) => invitation.id));

  for (const [invitationId, localExpiry] of locallyResentInvitationExpiries) {
    const expiryPassed = new Date(localExpiry).getTime() <= now;
    if ((!hasMore && !incomingIds.has(invitationId)) || expiryPassed) {
      locallyResentInvitationExpiries.delete(invitationId);
    }
  }

  return initialInvitations
    .filter((invitation) => !locallyCancelledInvitationIds.has(invitation.id))
    .map((invitation) => {
      const locallyResentExpiry = locallyResentInvitationExpiries.get(invitation.id);
      if (!locallyResentExpiry) {
        return invitation;
      }
      if (locallyResentExpiry === invitation.expiresAt) {
        locallyResentInvitationExpiries.delete(invitation.id);
        return invitation;
      }
      return {
        ...invitation,
        expiresAt: locallyResentExpiry,
        expired: false,
      };
    });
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
