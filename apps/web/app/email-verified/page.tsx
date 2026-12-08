import type { Metadata } from "next";
import Link from "next/link";

import { normalizeAuthCallbackURL } from "@/lib/auth-form-validation";

export const metadata: Metadata = {
  title: "Email verified | Feature Flags Platform",
  description: "Your email address has been verified.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

interface EmailVerifiedPageProps {
  readonly searchParams: Promise<{
    readonly callbackURL?: string | string[];
    readonly error?: string | string[];
  }>;
}

export default async function EmailVerifiedPage({
  searchParams,
}: EmailVerifiedPageProps) {
  const params = await searchParams;
  const requestedCallbackURL = Array.isArray(params.callbackURL)
    ? params.callbackURL[0]
    : params.callbackURL;
  const callbackURL = normalizeAuthCallbackURL(requestedCallbackURL);
  const verificationError = Array.isArray(params.error) ? params.error[0] : params.error;
  const verificationFailed = typeof verificationError === "string" && verificationError.length > 0;
  const signInHref = callbackURL === "/"
    ? "/sign-in"
    : "/sign-in?callbackURL=" + encodeURIComponent(callbackURL);

  return (
    <main className="auth-page">
      <section className="auth-panel" aria-labelledby="email-verified-title">
        <Link className="auth-brand" href="/">Feature Flags Platform</Link>
        <p className="eyebrow">Account verification</p>
        <h1 id="email-verified-title">
          {verificationFailed ? "Verification link could not be used" : "Email verified"}
        </h1>
        {verificationFailed ? (
          <p className="auth-error" role="alert">
            This verification link is invalid or expired. Sign in and request a new verification link.
          </p>
        ) : (
          <p className="auth-notice" role="status">
            Your email address has been verified. Sign in with your password to continue.
          </p>
        )}
        <p className="auth-switch">
          <Link href={signInHref}>Continue to sign in</Link>
        </p>
      </section>
    </main>
  );
}
