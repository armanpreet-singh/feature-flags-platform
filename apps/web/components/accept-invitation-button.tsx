"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { authClient } from "@/lib/auth-client";

interface AcceptInvitationButtonProps {
  readonly invitationId: string;
}

export function AcceptInvitationButton({
  invitationId,
}: AcceptInvitationButtonProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAccept() {
    setPending(true);
    setError(null);

    try {
      const result = await authClient.organization.acceptInvitation({
        invitationId,
      });

      if (result.error) {
        setError(
          "This invitation could not be accepted. Sign in with the invited email address and check that the invitation is still valid.",
        );
        return;
      }

      router.replace("/profile?joined=1");
      router.refresh();
    } catch {
      setError(
        "This invitation could not be accepted. Sign in with the invited email address and check that the invitation is still valid.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="invitation-actions">
      <button
        className="auth-submit"
        disabled={pending}
        onClick={handleAccept}
        type="button"
      >
        {pending ? "Accepting invitation…" : "Accept invitation"}
      </button>
      {error ? (
        <p className="auth-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
