import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AcceptInvitationButton } from "@/components/accept-invitation-button";
import { SendInvitationVerificationButton } from "@/components/send-invitation-verification-button";
import { SignOutButton } from "@/components/sign-out-button";
import { getCurrentPrincipal } from "@/lib/current-principal";

export const metadata: Metadata = {
  title: "Accept organization invitation | Feature Flags Platform",
  description: "Review and accept an invitation to join an organization.",
  referrer: "no-referrer",
};

interface AcceptInvitationPageProps {
  readonly searchParams: Promise<{
    readonly invitationId?: string | string[];
  }>;
}

export default async function AcceptInvitationPage({
  searchParams,
}: AcceptInvitationPageProps) {
  const params = await searchParams;
  const invitationId = Array.isArray(params.invitationId)
    ? params.invitationId[0]
    : params.invitationId;

  // Better Auth's default invitation IDs are opaque URL-safe identifiers.
  // Do not echo them into page content, logs, or external links.
  if (!invitationId || !/^[A-Za-z0-9_-]{1,128}$/.test(invitationId)) {
    notFound();
  }

  const callbackURL =
    "/accept-invitation?invitationId=" + encodeURIComponent(invitationId);
  const signInHref = "/sign-in?callbackURL=" + encodeURIComponent(callbackURL);
  const signUpHref = "/sign-up?callbackURL=" + encodeURIComponent(callbackURL);
  const principal = await getCurrentPrincipal();

  return (
    <main className="auth-page">
      <section className="auth-panel" aria-labelledby="invitation-title">
        <Link className="auth-brand" href="/">
          Feature Flags Platform
        </Link>

        <p className="eyebrow">Organization invitation</p>
        <h1 id="invitation-title">You’re invited</h1>
        <p className="auth-description">
          You have been invited to join an organization as a member. Sign in
          with the invited email address to review and accept the invitation.
        </p>

        {principal ? (
          <>
            <p className="auth-notice" role="status">
              Signed in as {principal.email || "your account"}. The invitation
              can only be accepted by its verified recipient.
            </p>
            {principal.emailVerified ? (
              <AcceptInvitationButton invitationId={invitationId} />
            ) : (
              <SendInvitationVerificationButton
                email={principal.email || ""}
                callbackURL={callbackURL}
              />
            )}
            <div className="invitation-account">
              <p className="auth-description">
                Using a different email address?
              </p>
              <SignOutButton redirectTo={signInHref} />
            </div>
          </>
        ) : (
          <div className="auth-form invitation-actions">
            <Link className="home-primary-link" href={signInHref}>
              Sign in to accept
            </Link>
            <Link className="home-secondary-link" href={signUpHref}>
              Create an account
            </Link>
          </div>
        )}

        <p className="auth-back">
          <Link href="/">Back to home</Link>
        </p>
      </section>
    </main>
  );
}
