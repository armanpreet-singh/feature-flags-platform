import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SignOutButton } from "@/components/sign-out-button";
import { getCurrentPrincipal } from "@/lib/current-principal";

export const metadata: Metadata = {
  title: "Your profile | Feature Flags Platform",
  description: "View your signed-in account profile.",
};

interface ProfilePageProps {
  readonly searchParams: Promise<{
    readonly joined?: string | string[];
  }>;
}

export default async function ProfilePage({ searchParams }: ProfilePageProps) {
  const principal = await getCurrentPrincipal();
  const params = await searchParams;
  const joinedNotice = params.joined === "1";

  if (!principal) {
    redirect("/sign-in");
  }

  return (
    <main className="auth-page">
      <section className="auth-panel" aria-labelledby="profile-title">
        <Link className="auth-brand" href="/">
          Feature Flags Platform
        </Link>

        <p className="eyebrow">Account</p>
        <h1 id="profile-title">Your profile</h1>
        <p className="auth-description">
          You are signed in. These details come from your verified account
          session.
        </p>

        {joinedNotice ? (
          <p className="auth-notice" role="status">
            You have joined the organization.
          </p>
        ) : null}

        <dl className="profile-details">
          <div>
            <dt>Name</dt>
            <dd>{principal.displayName || "Not provided"}</dd>
          </div>
          <div>
            <dt>Email address</dt>
            <dd>{principal.email || "Not available"}</dd>
          </div>
          <div>
            <dt>Email verification</dt>
            <dd>{principal.emailVerified ? "Verified" : "Not verified"}</dd>
          </div>
        </dl>

        <p className="auth-back">
          <Link href="/organizations">Manage organizations</Link>
        </p>

        <SignOutButton />

        <p className="auth-back">
          <Link href="/">Back to home</Link>
        </p>
      </section>
    </main>
  );
}
