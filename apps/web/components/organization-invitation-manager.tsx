"use client";

import { useEffect, useRef, useState } from "react";

import { authClient } from "@/lib/auth-client";

export interface PendingOrganizationInvitation {
  readonly id: string;
  readonly email: string;
  readonly role: string;
  readonly expiresAt: string | null;
  readonly expired: boolean;
}

const expiryFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

export function OrganizationInvitationManager({
  invitations: initialInvitations,
  canCancel,
  hasMore,
}: {
  readonly invitations: readonly PendingOrganizationInvitation[];
  readonly canCancel: boolean;
  readonly hasMore: boolean;
}) {
  const [invitations, setInvitations] = useState([...initialInvitations]);
  const [confirmingInvitationId, setConfirmingInvitationId] = useState<string | null>(null);
  const [pendingInvitationId, setPendingInvitationId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const locallyCancelledInvitationIds = useRef(new Set<string>());

  useEffect(() => {
    // A refresh may return a stale copy while a cancellation is settling.
    // Never resurrect a row already removed successfully in this component.
    setInvitations(
      initialInvitations.filter(
        (invitation) => !locallyCancelledInvitationIds.current.has(invitation.id),
      ),
    );
  }, [initialInvitations]);

  async function cancelInvitation(invitationId: string) {
    setError(null);
    setNotice(null);
    setPendingInvitationId(invitationId);

    try {
      const result = await authClient.organization.cancelInvitation({ invitationId });
      if (result.error) {
        setError("We could not cancel this invitation. Refresh and try again.");
        return;
      }

      locallyCancelledInvitationIds.current.add(invitationId);
      setInvitations((current) => current.filter((invitation) => invitation.id !== invitationId));
      setConfirmingInvitationId(null);
      setNotice("Invitation canceled.");
    } catch {
      setError("We could not cancel this invitation. Check your connection and try again.");
    } finally {
      setPendingInvitationId(null);
    }
  }

  return (
    <section className="organization-list" aria-labelledby="pending-invitations-title">
      <div className="organization-section-heading">
        <h2 id="pending-invitations-title">Pending invitations</h2>
        <span>{hasMore ? "100+" : invitations.length}</span>
      </div>

      {hasMore ? (
        <p className="organization-help">
          Showing the newest 100 pending invitations. Additional invitations are not shown here yet.
        </p>
      ) : null}
      {!canCancel ? (
        <p className="organization-help">
          You can view invitations, but your organization permissions do not allow cancellation.
        </p>
      ) : null}

      {invitations.length === 0 ? (
        <p className="organization-empty">There are no pending invitations for this organization.</p>
      ) : (
        <ul>
          {invitations.map((invitation) => {
            const confirming = confirmingInvitationId === invitation.id;
            const pending = pendingInvitationId === invitation.id;

            return (
              <li className="organization-card" key={invitation.id}>
                <div className="organization-card-copy">
                  <h3>{invitation.email}</h3>
                  <p>Role: {invitation.role}</p>
                  <p>
                    Expires: {invitation.expiresAt
                      ? expiryFormatter.format(new Date(invitation.expiresAt))
                      : "Expiry unavailable"}
                  </p>
                  {invitation.expired ? (
                    <p className="auth-error" role="status">Expired</p>
                  ) : null}
                </div>

                {canCancel ? (
                  confirming ? (
                    <div className="organization-invitation-actions">
                      <button
                        className="organization-switch"
                        disabled={pendingInvitationId !== null}
                        onClick={() => setConfirmingInvitationId(null)}
                        type="button"
                      >
                        Keep invitation
                      </button>
                      <button
                        className="organization-switch"
                        disabled={pending}
                        onClick={() => void cancelInvitation(invitation.id)}
                        type="button"
                      >
                        {pending ? "Canceling…" : "Confirm cancellation"}
                      </button>
                    </div>
                  ) : (
                    <button
                      aria-label={`Cancel invitation for ${invitation.email}`}
                      className="organization-switch"
                      disabled={pendingInvitationId !== null}
                      onClick={() => setConfirmingInvitationId(invitation.id)}
                      type="button"
                    >
                      Cancel invitation
                    </button>
                  )
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {error ? <p className="auth-error" role="alert">{error}</p> : null}
      {notice ? <p className="auth-notice" role="status">{notice}</p> : null}
    </section>
  );
}
