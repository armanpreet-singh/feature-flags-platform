"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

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
  const router = useRouter();
  const [invitations, setInvitations] = useState([...initialInvitations]);
  const [confirmingInvitationId, setConfirmingInvitationId] = useState<string | null>(null);
  const [pendingInvitationId, setPendingInvitationId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const locallyCancelledInvitationIds = useRef(new Set<string>());
  const inFlightCancellationIds = useRef(new Set<string>());

  useEffect(() => {
    setInvitations((current) => {
      const next = initialInvitations.filter(
        (invitation) => !locallyCancelledInvitationIds.current.has(invitation.id),
      );
      const nextIds = new Set(next.map((invitation) => invitation.id));

      // Preserve rows whose cancellation is unresolved even if a background
      // refresh temporarily omits them. The mutation result decides their fate.
      for (const invitation of current) {
        if (
          inFlightCancellationIds.current.has(invitation.id) &&
          !nextIds.has(invitation.id) &&
          !locallyCancelledInvitationIds.current.has(invitation.id)
        ) {
          next.push(invitation);
          nextIds.add(invitation.id);
        }
      }
      return next;
    });
  }, [initialInvitations]);

  async function cancelInvitation(invitationId: string) {
    setError(null);
    setNotice(null);
    inFlightCancellationIds.current.add(invitationId);
    setPendingInvitationId(invitationId);

    try {
      const result = await authClient.organization.cancelInvitation({ invitationId });
      if (result.error) {
        inFlightCancellationIds.current.delete(invitationId);
        setError("We could not cancel this invitation. Refresh and try again.");
        router.refresh();
        return;
      }

      inFlightCancellationIds.current.delete(invitationId);
      locallyCancelledInvitationIds.current.add(invitationId);
      setInvitations((current) => current.filter((invitation) => invitation.id !== invitationId));
      setConfirmingInvitationId(null);
      setNotice("Invitation canceled.");
      // Refill the bounded list and recalculate its 100+ indicator.
      router.refresh();
    } catch {
      inFlightCancellationIds.current.delete(invitationId);
      setError("We could not cancel this invitation. Check your connection and try again.");
      router.refresh();
    } finally {
      inFlightCancellationIds.current.delete(invitationId);
      setPendingInvitationId(null);
    }
  }

  return (
    <section className="organization-list" aria-labelledby="pending-invitations-title">
      <div className="organization-section-heading">
        <h2 id="pending-invitations-title">Pending invitations</h2>
        <span>{hasMore && invitations.length === 100 ? "100+" : invitations.length}</span>
      </div>

      {hasMore && invitations.length === 100 ? (
        <p className="organization-help">
          Showing the newest 100 pending invitations. Additional invitations are not shown here yet.
        </p>
      ) : hasMore ? (
        <p className="organization-help">Refreshing the remaining pending invitations…</p>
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
