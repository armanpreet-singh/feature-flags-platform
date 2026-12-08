"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { authClient } from "@/lib/auth-client";
import { SendVerificationEmailButton } from "@/components/send-verification-email-button";
import {
  authRequestErrorMessage,
  normalizeAuthCallbackURL,
  normalizeAuthEmail,
  validateRegistrationInput,
  validateSignInInput,
  type AuthFormMode,
} from "@/lib/auth-form-validation";

interface AuthFormProps {
  readonly mode: AuthFormMode;
  readonly registrationNotice?: boolean;
  readonly callbackURL?: string;
}

interface FormMessage {
  readonly kind: "error" | "success";
  readonly text: string;
}

export function AuthForm({
  mode,
  registrationNotice = false,
  callbackURL: requestedCallbackURL,
}: AuthFormProps) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [verificationRequired, setVerificationRequired] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);
  const [message, setMessage] = useState<FormMessage | null>(null);

  const isSignUp = mode === "sign-up";
  const callbackURL = normalizeAuthCallbackURL(requestedCallbackURL);
  const callbackQuery =
    callbackURL === "/" ? "" : "?callbackURL=" + encodeURIComponent(callbackURL);
  const verificationCallbackURL =
    "/email-verified?callbackURL=" + encodeURIComponent(callbackURL);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);

    const validationMessage = isSignUp
      ? validateRegistrationInput({ name, email, password, confirmPassword })
      : validateSignInInput({ email, password });

    if (validationMessage) {
      setMessage({ kind: "error", text: validationMessage });
      return;
    }

    setPending(true);

    try {
      if (isSignUp) {
        const result = await authClient.signUp.email({
          name: name.trim(),
          email: normalizeAuthEmail(email),
          password,
          callbackURL: verificationCallbackURL,
        });

        if (result.error) {
          setMessage({
            kind: "error",
            text: authRequestErrorMessage("sign-up", result.error.status),
          });
          return;
        }

        // Auto sign-in is disabled to reduce account-enumeration signals.
        // The same neutral confirmation is shown for an accepted request.
        router.replace("/sign-in?registered=1" + (callbackQuery ? "&" + callbackQuery.slice(1) : ""));
        router.refresh();
        return;
      }

      const result = await authClient.signIn.email({
        email: normalizeAuthEmail(email),
        password,
        rememberMe: true,
        callbackURL,
      });

      if (result.error) {
        const emailNotVerified = result.error.code === "EMAIL_NOT_VERIFIED";
        setVerificationRequired(emailNotVerified);
        setMessage({
          kind: "error",
          text: emailNotVerified
            ? "Verify your email address before signing in. You can request another verification link below."
            : authRequestErrorMessage("sign-in", result.error.status),
        });
        return;
      }

      setVerificationRequired(false);

      router.replace(callbackURL);
      router.refresh();
    } catch {
      setMessage({
        kind: "error",
        text: authRequestErrorMessage(mode),
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-panel" aria-labelledby="auth-title">
        <Link className="auth-brand" href="/">
          Feature Flags Platform
        </Link>

        <p className="eyebrow">{isSignUp ? "Create an account" : "Welcome back"}</p>
        <h1 id="auth-title">{isSignUp ? "Get started" : "Sign in"}</h1>
        <p className="auth-description">
          {isSignUp
            ? "Create your account with your name, email address, and password."
            : "Use your email address and password to continue."}
        </p>

        {registrationNotice && !isSignUp ? (
          <p className="auth-notice" role="status">
            If your registration was accepted, check your inbox for a verification link. If it does not arrive, enter your email and password below to request another link.
          </p>
        ) : null}

        <form className="auth-form" data-hydrated={hydrated ? "true" : "false"} onSubmit={handleSubmit}>
          {isSignUp ? (
            <label className="auth-field">
              <span>Name</span>
              <input
                autoComplete="name"
                maxLength={100}
                minLength={2}
                name="name"
                onChange={(event) => setName(event.currentTarget.value)}
                required
                value={name}
              />
            </label>
          ) : null}

          <label className="auth-field">
            <span>Email address</span>
            <input
              autoComplete="email"
              maxLength={254}
              name="email"
              onChange={(event) => {
                setEmail(event.currentTarget.value);
                setVerificationRequired(false);
              }}
              required
              type="email"
              value={email}
            />
          </label>

          <label className="auth-field">
            <span>Password</span>
            <input
              autoComplete={isSignUp ? "new-password" : "current-password"}
              maxLength={128}
              minLength={isSignUp ? 12 : 1}
              name="password"
              onChange={(event) => setPassword(event.currentTarget.value)}
              required
              type="password"
              value={password}
            />
            {isSignUp ? (
              <small>Use 12 to 128 characters.</small>
            ) : null}
          </label>

          {isSignUp ? (
            <label className="auth-field">
              <span>Confirm password</span>
              <input
                autoComplete="new-password"
                maxLength={128}
                minLength={12}
                name="confirmPassword"
                onChange={(event) =>
                  setConfirmPassword(event.currentTarget.value)
                }
                required
                type="password"
                value={confirmPassword}
              />
            </label>
          ) : null}

          {message ? (
            <p
              className={message.kind === "error" ? "auth-error" : "auth-notice"}
              role={message.kind === "error" ? "alert" : "status"}
            >
              {message.text}
            </p>
          ) : null}

          {!isSignUp && verificationRequired && email.trim().length > 0 ? (
            <SendVerificationEmailButton
              email={normalizeAuthEmail(email)}
              callbackURL={verificationCallbackURL}
            />
          ) : null}

          <button className="auth-submit" disabled={pending} type="submit">
            {pending
              ? "Please wait…"
              : isSignUp
                ? "Create account"
                : "Sign in"}
          </button>
        </form>

        {!isSignUp ? (
          <p className="auth-switch">
            <Link href="/forgot-password">Forgot your password?</Link>
          </p>
        ) : null}

        <p className="auth-switch">
          {isSignUp ? "Already have an account?" : "New to the platform?"}{" "}
          <Link href={(isSignUp ? "/sign-in" : "/sign-up") + callbackQuery}>
            {isSignUp ? "Sign in" : "Create an account"}
          </Link>
        </p>

        <p className="auth-back">
          <Link href="/">Back to home</Link>
        </p>
      </section>
    </main>
  );
}
