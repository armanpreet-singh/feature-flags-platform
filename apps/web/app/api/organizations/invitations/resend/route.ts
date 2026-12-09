import {
  auth,
  organizationInvitationResendEnabled,
  OrganizationInvitationResendError,
  resendPendingOrganizationInvitation,
} from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const privateHeaders = { "Cache-Control": "private, no-store" };

function configuredOrigin(): string | null {
  const value = process.env.BETTER_AUTH_URL;
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function isSameOriginMutation(request: Request): boolean {
  const expectedOrigin = configuredOrigin();
  return Boolean(expectedOrigin && request.headers.get("origin") === expectedOrigin);
}

function parseInvitationId(value: unknown): string | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (Object.keys(record).length !== 1 || typeof record.invitationId !== "string") {
    return null;
  }
  const invitationId = record.invitationId;
  return invitationId.length >= 1 && invitationId.length <= 128 &&
    invitationId.trim() === invitationId
    ? invitationId
    : null;
}

export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginMutation(request)) {
    return Response.json(
      { message: "This invitation request is not allowed." },
      { status: 403, headers: privateHeaders },
    );
  }

  let session: Awaited<ReturnType<typeof auth.api.getSession>>;
  try {
    session = await auth.api.getSession({ headers: request.headers });
  } catch {
    return Response.json(
      { message: "Invitation management is temporarily unavailable." },
      { status: 503, headers: privateHeaders },
    );
  }
  if (!session) {
    return Response.json(
      { message: "Sign in before resending an invitation." },
      { status: 401, headers: privateHeaders },
    );
  }

  // Resolve the tenant only from the validated session, never from browser input.
  const organizationId = session.session.activeOrganizationId;
  if (!organizationId) {
    return Response.json(
      { message: "Select an organization before resending an invitation." },
      { status: 403, headers: privateHeaders },
    );
  }

  let permission = false;
  try {
    const result = await auth.api.hasPermission({
      headers: request.headers,
      body: {
        organizationId,
        permissions: { invitation: ["create"] },
      },
    });
    permission = result.success;
  } catch {
    permission = false;
  }
  if (!permission) {
    return Response.json(
      { message: "Your active organization role cannot resend invitations." },
      { status: 403, headers: privateHeaders },
    );
  }

  const payload: unknown = await request.json().catch(() => null);
  const invitationId = parseInvitationId(payload);
  if (!invitationId) {
    return Response.json(
      { message: "A valid invitation identifier is required." },
      { status: 400, headers: privateHeaders },
    );
  }

  if (!organizationInvitationResendEnabled) {
    return Response.json(
      { message: "Invitation email delivery is not configured." },
      { status: 503, headers: privateHeaders },
    );
  }

  try {
    const result = await resendPendingOrganizationInvitation(organizationId, invitationId);
    return Response.json(
      { expiresAt: result.expiresAt.toISOString(), resent: result.resent },
      { headers: privateHeaders },
    );
  } catch (error) {
    if (error instanceof OrganizationInvitationResendError) {
      if (error.code === "not_found") {
        return Response.json(
          { message: "The invitation could not be found in the active organization." },
          { status: 404, headers: privateHeaders },
        );
      }
      if (error.code === "expired") {
        return Response.json(
          { message: "Expired invitations cannot be resent. Create a new invitation instead." },
          { status: 409, headers: privateHeaders },
        );
      }
      if (error.code === "not_pending") {
        return Response.json(
          { message: "Only pending invitations can be resent." },
          { status: 409, headers: privateHeaders },
        );
      }
      return Response.json(
        { message: "Invitation email delivery failed. The existing invitation remains unchanged." },
        { status: 502, headers: privateHeaders },
      );
    }
    return Response.json(
      { message: "The invitation could not be resent. Refresh and try again." },
      { status: 503, headers: privateHeaders },
    );
  }
}
