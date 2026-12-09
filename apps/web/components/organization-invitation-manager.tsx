"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { authClient } from "@/lib/auth-client";
import {
  getPendingOrganizationInvitationCountLabel,
  reconcilePendingOrganizationInvitations,
} from "@/lib/organization-invitation-manager-state.mjs";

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
    setInvitations((current) =>
      reconcilePendingOrganizationInvitations(
        current,
        initialInvitations,
        inFlightCancellationIds.current,
        locallyCancelledInvitationIds.current,
      ),
    );
  }, [initialInvitations]);

  async function cancelInvitation(invitationId: string) {
    // The UI intentionally serializes cancellation mutations.
    if (inFlightCancellationIds.current.size > 0) {
      return;
    }

    setError(null);
    setNotice(null);
    inFlightCancellationIds.current.add(invitationId);
    setPendingInvitationId(invitationId);
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    try {
      const result = await Promise.race([
        authClient.organization.cancelInvitation({ invitationId }),
        new Promise<never>((_, reject) => {
          timeoutId = setTimeout(
            () => reject(new Error("Invitation cancellation timed out.")),
            15_000,
          );
        }),
      ]);
      if (result.error) {
        setError("We could not cancel this invitation. Refresh the page and try again.");
        return;
      }

      locallyCancelledInvitationIds.current.add(invitationId);
      setInvitations((current) => current.filter((invitation) => invitation.id !== invitationId));
      setConfirmingInvitationId(null);
      setNotice("Invitation canceled.");
      // Refill the bounded list and recalculate its 100+ indicator.
      router.refresh();
    } catch {
      setError(
        "Cancellation could not be confirmed. Refresh the page to verify its status before retrying.",
      );
    } finally {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
      inFlightCancellationIds.current.delete(invitationId);
      setPendingInvitationId(null);
    }
  }

  return (
    <section className="organization-list" aria-labelledby="pending-invitations-title">
      <div className="organization-section-heading">
        <h2 id="pending-invitations-title">Pending invitations</h2>
        <span>{getPendingOrganizationInvitationCountLabel({
          hasMore,
          visibleCount: invitations.length,
        })}</span>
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
                        disabled={pendingInvitationId !== null}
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
