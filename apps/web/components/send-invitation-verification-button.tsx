"use client";

import { useState } from "react";

import { authClient } from "@/lib/auth-client";

export function SendInvitationVerificationButton({
  email,
  callbackURL,
}: {
  readonly email: string;
  readonly callbackURL: string;
}) {
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSend() {
    setPending(true);
    setError(null);
    setSent(false);

    try {
      const result = await authClient.sendVerificationEmail({
        email,
        callbackURL,
      });
      if (result.error) {
        setError("The verification email could not be sent. Confirm email delivery is configured, then try again.");
        return;
      }
      setSent(true);
    } catch {
      setError("The verification email could not be sent. Confirm email delivery is configured, then try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="invitation-actions">
      <button className="auth-submit" disabled={pending || sent} onClick={handleSend} type="button">
        {pending ? "Sending verification email…" : sent ? "Verification email sent" : "Send verification email"}
      </button>
      {sent ? (
        <p className="auth-notice" role="status">
          Check your inbox and follow the verification link. After verification, return here and sign in to continue.
        </p>
      ) : null}
      {error ? (
        <p className="auth-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
