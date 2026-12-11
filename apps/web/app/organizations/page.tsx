import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { OrganizationInvitationManager } from "@/components/organization-invitation-manager";
import { OrganizationManager } from "@/components/organization-manager";
import {
  auth,
  getPendingOrganizationInvitationManagerData,
  organizationInvitationResendEnabled,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Organizations | Feature Flags Platform",
  description: "Create and select the organizations you belong to.",
};

export default async function OrganizationsPage() {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });

  if (!session) {
    redirect("/sign-in?callbackURL=%2Forganizations");
  }

  const organizations = await auth.api.listOrganizations({
    headers: requestHeaders,
  });
  const activeOrganizationId = session.session.activeOrganizationId ?? null;
  let canCreateInvitations = false;
  let canListInvitations = false;
  let canCancelInvitations = false;
  let hasMorePendingInvitations = false;
  let pendingInvitations: {
    id: string;
    email: string | null;
    role: string;
    expiresAt: string | null;
    expired: boolean;
  }[] = [];

  if (activeOrganizationId) {
    try {
      const invitationManagerData = await getPendingOrganizationInvitationManagerData(
        requestHeaders,
        activeOrganizationId,
      );
      canCreateInvitations = invitationManagerData.canCreate;
      canListInvitations = invitationManagerData.canList;
      canCancelInvitations = invitationManagerData.canCancel;

      if (canListInvitations) {
        hasMorePendingInvitations = invitationManagerData.invitations.length > 100;
        pendingInvitations = invitationManagerData.invitations.slice(0, 100).map((invitation) => {
          const expiry = new Date(invitation.expiresAt);
          const invalidExpiry = Number.isNaN(expiry.getTime());
          return {
            id: invitation.id,
            email: invitation.email,
            role: invitation.role ?? "member",
            expiresAt: invalidExpiry ? null : expiry.toISOString(),
            expired: !invalidExpiry && expiry.getTime() <= Date.now(),
          };
        });
      }
    } catch {
      // Keep the page usable when a stale membership or provider/database
      // error prevents a safe invitation-management decision.
      console.warn("Organization invitation permission or listing check failed.");
      canCreateInvitations = false;
      canListInvitations = false;
      canCancelInvitations = false;
      hasMorePendingInvitations = false;
      pendingInvitations = [];
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-panel organization-panel" aria-labelledby="organizations-title">
        <Link className="auth-brand" href="/">
          Feature Flags Platform
        </Link>

        <p className="eyebrow">Workspace</p>
        <h1 id="organizations-title">Your organizations</h1>
        <p className="auth-description">
          Create an organization or select one you already belong to. The
          organization creator becomes its initial owner.
        </p>

        <OrganizationManager
          activeOrganizationId={activeOrganizationId}
          organizations={organizations.map((organization) => ({
            id: organization.id,
            name: organization.name,
            slug: organization.slug,
          }))}
        />
        {canListInvitations ? (
          <OrganizationInvitationManager
            key={activeOrganizationId}
            invitations={pendingInvitations}
            canCancel={canCancelInvitations}
            canResend={canCreateInvitations && organizationInvitationResendEnabled}
            hasMore={hasMorePendingInvitations}
          />
        ) : null}

        <p className="auth-back">
          <Link href="/dashboard">Open feature dashboard</Link>
        </p>
        <p className="auth-back">
          <Link href="/profile">Back to profile</Link>
        </p>
      </section>
    </main>
  );
}
