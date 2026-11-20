"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { authClient } from "@/lib/auth-client";

export function SignOutButton({
  redirectTo = "/sign-in",
}: {
  readonly redirectTo?: string;
} = {}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignOut() {
    setPending(true);
    setError(null);

    try {
      const result = await authClient.signOut();

      if (result.error) {
        setError("We couldn't sign you out. Please try again.");
        return;
      }

      router.replace(redirectTo);
      router.refresh();
    } catch {
      setError("We couldn't sign you out. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <button
        className="auth-submit"
        disabled={pending}
        onClick={handleSignOut}
        type="button"
      >
        {pending ? "Signing out…" : "Sign out"}
      </button>
      {error ? (
        <p className="auth-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
