"use client";

import { useEffect, useState } from "react";

import { authClient } from "@/lib/auth-client";

export interface PendingOrganizationInvitation {
  readonly id: string;
  readonly email: string;
  readonly role: string;
  readonly expiresAt: string | null;
}

export function OrganizationInvitationManager({
  invitations: initialInvitations,
}: {
  readonly invitations: readonly PendingOrganizationInvitation[];
}) {
  const [invitations, setInvitations] = useState([...initialInvitations]);
  const [confirmingInvitationId, setConfirmingInvitationId] = useState<string | null>(null);
  const [pendingInvitationId, setPendingInvitationId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setInvitations([...initialInvitations]);
    setConfirmingInvitationId(null);
    setError(null);
    setNotice(null);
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
        <span>{invitations.length}</span>
      </div>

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
                      ? new Date(invitation.expiresAt).toLocaleString()
                      : "Expiry unavailable"}
                  </p>
                </div>

                {confirming ? (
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
                )}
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
