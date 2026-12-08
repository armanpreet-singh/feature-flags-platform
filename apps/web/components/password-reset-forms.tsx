"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { authClient } from "@/lib/auth-client";
import {
  normalizeAuthEmail,
  validatePasswordResetInput,
  validatePasswordResetRequestInput,
} from "@/lib/auth-form-validation";

interface FormMessage {
  readonly kind: "error" | "success";
  readonly text: string;
}

export function PasswordResetRequestForm({
  redirectTo,
}: {
  readonly redirectTo: string;
}) {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<FormMessage | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);

    const validationMessage = validatePasswordResetRequestInput(email);
    if (validationMessage) {
      setMessage({ kind: "error", text: validationMessage });
      return;
    }

    setPending(true);
    try {
      const result = await authClient.requestPasswordReset({
        email: normalizeAuthEmail(email),
        redirectTo,
      });
      if (result.error) {
        setMessage({
          kind: "error",
          text: "We could not process this request right now. Please try again later.",
        });
        return;
      }

      // Better Auth returns the same confirmation whether or not the email
      // belongs to an account. Never reflect account existence in the UI.
      setMessage({
        kind: "success",
        text: "If an account exists for that address, password reset instructions will be sent.",
      });
    } catch {
      setMessage({
        kind: "error",
        text: "We could not process this request right now. Please try again later.",
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-panel" aria-labelledby="password-reset-request-title">
        <Link className="auth-brand" href="/">Feature Flags Platform</Link>
        <p className="eyebrow">Account recovery</p>
        <h1 id="password-reset-request-title">Forgot your password?</h1>
        <p className="auth-description">
          Enter the email address associated with your account. If it exists, we will send a password reset link.
        </p>

        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="auth-field">
            <span>Email address</span>
            <input
              autoComplete="email"
              maxLength={254}
              name="email"
              onChange={(event) => setEmail(event.currentTarget.value)}
              required
              type="email"
              value={email}
            />
          </label>
          {message ? (
            <p className={message.kind === "error" ? "auth-error" : "auth-notice"}
              role={message.kind === "error" ? "alert" : "status"}>
              {message.text}
            </p>
          ) : null}
          <button className="auth-submit" disabled={pending} type="submit">
            {pending ? "Please wait…" : "Send reset link"}
          </button>
        </form>

        <p className="auth-switch">
          <Link href="/sign-in">Back to sign in</Link>
        </p>
      </section>
    </main>
  );
}

export function PasswordResetForm({
  token,
  invalidLink = false,
}: {
  readonly token: string | null;
  readonly invalidLink?: boolean;
}) {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<FormMessage | null>(null);
  const [completed, setCompleted] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);

    const validationMessage = validatePasswordResetInput({
      newPassword,
      confirmPassword,
    });
    if (validationMessage) {
      setMessage({ kind: "error", text: validationMessage });
      return;
    }
    if (!token) {
      setMessage({
        kind: "error",
        text: "This password reset link is invalid or expired. Request a new link.",
      });
      return;
    }

    setPending(true);
    try {
      const result = await authClient.resetPassword({ newPassword, token });
      if (result.error) {
        setMessage({
          kind: "error",
          text: "This password reset link is invalid, expired, or already used. Request a new link.",
        });
        return;
      }

      // Remove the one-time token from the address bar and browser history.
      window.history.replaceState(null, "", "/reset-password");
      setNewPassword("");
      setConfirmPassword("");
      setCompleted(true);
    } catch {
      setMessage({
        kind: "error",
        text: "This password reset link could not be used. Request a new link.",
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-panel" aria-labelledby="password-reset-title">
        <Link className="auth-brand" href="/">Feature Flags Platform</Link>
        <p className="eyebrow">Account recovery</p>
        <h1 id="password-reset-title">Choose a new password</h1>

        {completed ? (
          <>
            <p className="auth-notice" role="status">
              Your password has been updated. Active sessions have been signed out; sign in again with your new password.
            </p>
            <p className="auth-switch"><Link href="/sign-in">Sign in</Link></p>
          </>
        ) : invalidLink || !token ? (
          <>
            <p className="auth-error" role="alert">
              This password reset link is invalid or expired. Request a new link to continue.
            </p>
            <p className="auth-switch"><Link href="/forgot-password">Request another reset link</Link></p>
          </>
        ) : (
          <>
            <p className="auth-description">Use a password between 12 and 128 characters.</p>
            <form className="auth-form" onSubmit={handleSubmit}>
              <label className="auth-field">
                <span>New password</span>
                <input
                  autoComplete="new-password"
                  maxLength={128}
                  minLength={12}
                  name="newPassword"
                  onChange={(event) => setNewPassword(event.currentTarget.value)}
                  required
                  type="password"
                  value={newPassword}
                />
              </label>
              <label className="auth-field">
                <span>Confirm new password</span>
                <input
                  autoComplete="new-password"
                  maxLength={128}
                  minLength={12}
                  name="confirmPassword"
                  onChange={(event) => setConfirmPassword(event.currentTarget.value)}
                  required
                  type="password"
                  value={confirmPassword}
                />
              </label>
              {message ? (
                <p className={message.kind === "error" ? "auth-error" : "auth-notice"}
                  role={message.kind === "error" ? "alert" : "status"}>
                  {message.text}
                </p>
              ) : null}
              <button className="auth-submit" disabled={pending} type="submit">
                {pending ? "Please wait…" : "Update password"}
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
