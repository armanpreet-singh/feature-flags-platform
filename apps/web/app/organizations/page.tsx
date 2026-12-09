import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { OrganizationInvitationManager } from "@/components/organization-invitation-manager";
import { OrganizationManager } from "@/components/organization-manager";
import { auth } from "@/lib/auth";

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
  let canManageInvitations = false;
  let pendingInvitations: {
    id: string;
    email: string;
    role: string;
    expiresAt: string | null;
  }[] = [];

  if (activeOrganizationId) {
    try {
      const permission = await auth.api.hasPermission({
        headers: requestHeaders,
        body: {
          organizationId: activeOrganizationId,
          permissions: { invitation: ["create", "cancel"] },
        },
      });
      canManageInvitations = permission.success;

      if (canManageInvitations) {
        try {
          const invitations = await auth.api.listInvitations({
            headers: requestHeaders,
            query: { organizationId: activeOrganizationId },
          });
          // Better Auth 1.7.25 does not expose pagination for listInvitations.
          // Bound the server-rendered/client payload until the provider API supports it.
          pendingInvitations = invitations
            .filter((invitation) => invitation.status === "pending")
            .slice(0, 100)
            .map((invitation) => {
              const expiry = new Date(invitation.expiresAt);
              return {
                id: invitation.id,
                email: invitation.email,
                role: invitation.role,
                expiresAt: Number.isNaN(expiry.getTime()) ? null : expiry.toISOString(),
              };
            });
        } catch {
          // A stale membership or concurrent permission change must not
          // make the organization switcher unavailable.
          canManageInvitations = false;
          pendingInvitations = [];
        }
      }
    } catch {
      // Fail closed if the active organization is no longer accessible.
      canManageInvitations = false;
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
        {canManageInvitations ? (
          <OrganizationInvitationManager
            key={activeOrganizationId}
            invitations={pendingInvitations}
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
