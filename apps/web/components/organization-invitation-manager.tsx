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
  canResend,
  hasMore,
}: {
  readonly invitations: readonly PendingOrganizationInvitation[];
  readonly canCancel: boolean;
  readonly canResend: boolean;
  readonly hasMore: boolean;
}) {
  const [invitations, setInvitations] = useState([...initialInvitations]);
  const [confirmingInvitationId, setConfirmingInvitationId] = useState<string | null>(null);
  const [pendingInvitationId, setPendingInvitationId] = useState<string | null>(null);
  const [pendingResendInvitationId, setPendingResendInvitationId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const locallyCancelledInvitationIds = useRef(new Set<string>());
  const locallyResentInvitationExpiries = useRef(new Map<string, string>());
  const activeInvitationMutationRef = useRef(false);
  const mountedRef = useRef(false);
  const activeResendControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeResendControllerRef.current?.abort("unmounted");
      activeResendControllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    // A refresh may return a stale copy while a mutation is settling. Never
    // resurrect a locally cancelled row or lose a confirmed resend expiry.
    const incomingIds = new Set(initialInvitations.map((invitation) => invitation.id));
    for (const [invitationId, localExpiry] of locallyResentInvitationExpiries.current) {
      const expiryPassed = new Date(localExpiry).getTime() <= Date.now();
      if ((!hasMore && !incomingIds.has(invitationId)) || expiryPassed) {
        locallyResentInvitationExpiries.current.delete(invitationId);
      }
    }

    setInvitations(
      initialInvitations
        .filter(
          (invitation) => !locallyCancelledInvitationIds.current.has(invitation.id),
        )
        .map((invitation) => {
          const locallyResentExpiry =
            locallyResentInvitationExpiries.current.get(invitation.id);
          if (!locallyResentExpiry) {
            return invitation;
          }
          if (locallyResentExpiry === invitation.expiresAt) {
            locallyResentInvitationExpiries.current.delete(invitation.id);
            return invitation;
          }
          return {
            ...invitation,
            expiresAt: locallyResentExpiry,
            expired: false,
          };
        }),
    );
  }, [initialInvitations, hasMore]);

  async function cancelInvitation(invitationId: string) {
    if (activeInvitationMutationRef.current) return;
    activeInvitationMutationRef.current = true;
    setError(null);
    setNotice(null);
    setPendingInvitationId(invitationId);

    try {
      const result = await authClient.organization.cancelInvitation({ invitationId });
      if (!mountedRef.current) return;
      if (result.error) {
        setError("We could not cancel this invitation. Refresh and try again.");
        return;
      }

      locallyCancelledInvitationIds.current.add(invitationId);
      locallyResentInvitationExpiries.current.delete(invitationId);
      setInvitations((current) => current.filter((invitation) => invitation.id !== invitationId));
      setConfirmingInvitationId(null);
      setNotice("Invitation canceled.");
    } catch {
      if (mountedRef.current) {
        setError("We could not cancel this invitation. Check your connection and try again.");
      }
    } finally {
      activeInvitationMutationRef.current = false;
      if (mountedRef.current) {
        setPendingInvitationId(null);
      }
    }
  }

  async function resendInvitation(invitationId: string) {
    // Share a synchronous guard across cancel/resend; React state can lag a
    // rapid interaction and must not permit competing lifecycle mutations.
    if (activeInvitationMutationRef.current) return;
    activeInvitationMutationRef.current = true;

    setError(null);
    setNotice(null);
    setConfirmingInvitationId(null);
    setPendingResendInvitationId(invitationId);

    const controller = new AbortController();
    activeResendControllerRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort("timeout"), 90_000);
    try {
      const response = await fetch("/api/organizations/invitations/resend", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ invitationId }),
        signal: controller.signal,
      });
      if (!mountedRef.current || controller.signal.aborted) {
        if (mountedRef.current && controller.signal.reason !== "unmounted") {
          setError("The resend could not be confirmed. Refresh the page to verify its status before retrying.");
        }
        return;
      }

      const payload = await response.json().catch(() => ({})) as {
        expiresAt?: string;
        resent?: boolean;
        message?: string;
      };
      if (!mountedRef.current || controller.signal.aborted) {
        if (mountedRef.current && controller.signal.reason !== "unmounted") {
          setError("The resend could not be confirmed. Refresh the page to verify its status before retrying.");
        }
        return;
      }

      if (
        !response.ok ||
        typeof payload.expiresAt !== "string" ||
        typeof payload.resent !== "boolean"
      ) {
        setError(payload.message ?? "We could not resend this invitation. Refresh and try again.");
        return;
      }
      const expiresAt = payload.expiresAt;
      const expiresAtDate = new Date(expiresAt);
      if (Number.isNaN(expiresAtDate.getTime())) {
        setError("The invitation response was invalid. Refresh and try again.");
        return;
      }

      locallyResentInvitationExpiries.current.set(invitationId, expiresAt);
      setInvitations((current) => current.map((invitation) =>
        invitation.id === invitationId
          ? { ...invitation, expiresAt, expired: false }
          : invitation,
      ));
      setNotice(
        payload.resent
          ? "A new invitation email was sent. The expiry shown above is the current invitation expiry."
          : "This invitation was resent recently. No additional email was sent.",
      );
    } catch {
      if (mountedRef.current && controller.signal.reason !== "unmounted") {
        setError(
          "The resend could not be confirmed. Refresh the page to verify its status before retrying.",
        );
      }
    } finally {
      clearTimeout(timeoutId);
      activeInvitationMutationRef.current = false;
      if (activeResendControllerRef.current === controller) {
        activeResendControllerRef.current = null;
      }
      if (mountedRef.current && controller.signal.reason !== "unmounted") {
        setPendingResendInvitationId(null);
      }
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
            const resending = pendingResendInvitationId === invitation.id;
            const parsedExpiry = invitation.expiresAt ? new Date(invitation.expiresAt) : null;
            const validExpiry =
              parsedExpiry !== null && !Number.isNaN(parsedExpiry.getTime())
                ? parsedExpiry
                : null;
            const hasValidExpiry = validExpiry !== null;
            const mutationPending = pendingInvitationId !== null || pendingResendInvitationId !== null;

            return (
              <li className="organization-card" key={invitation.id}>
                <div className="organization-card-copy">
                  <h3>{invitation.email}</h3>
                  <p>Role: {invitation.role}</p>
                  <p>
                    Expires: {validExpiry !== null
                      ? expiryFormatter.format(validExpiry)
                      : "Expiry unavailable"}
                  </p>
                  {invitation.expired ? (
                    <p className="auth-error" role="status">Expired</p>
                  ) : null}
                </div>

                <div className="organization-invitation-actions">
                  {canResend && !invitation.expired && hasValidExpiry ? (
                    <button
                      aria-label={`Resend invitation for ${invitation.email}`}
                      className="organization-switch"
                      disabled={mutationPending}
                      onClick={() => void resendInvitation(invitation.id)}
                      type="button"
                    >
                      {resending ? "Resending…" : "Resend invitation"}
                    </button>
                  ) : null}
                  {canResend && invitation.expired ? (
                    <p className="organization-help">Expired invitations cannot be resent. Create a new invitation instead.</p>
                  ) : null}
                  {canResend && !invitation.expired && !hasValidExpiry ? (
                    <p className="organization-help">
                      The expiry is unavailable, so this invitation cannot be resent yet. Refresh the page; create a new invitation if the expiry remains unavailable.
                    </p>
                  ) : null}
                  {canCancel ? (
                    confirming ? (
                      <>
                        <button
                          className="organization-switch"
                          disabled={mutationPending}
                          onClick={() => setConfirmingInvitationId(null)}
                          type="button"
                        >
                          Keep invitation
                        </button>
                        <button
                          className="organization-switch"
                          disabled={mutationPending}
                          onClick={() => void cancelInvitation(invitation.id)}
                          type="button"
                        >
                          {pending ? "Canceling…" : "Confirm cancellation"}
                        </button>
                      </>
                    ) : (
                      <button
                        aria-label={`Cancel invitation for ${invitation.email}`}
                        className="organization-switch"
                        disabled={mutationPending}
                        onClick={() => setConfirmingInvitationId(invitation.id)}
                        type="button"
                      >
                        Cancel invitation
                      </button>
                    )
                  ) : null}
                </div>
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
