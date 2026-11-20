import { APIError } from "better-auth/api";

import { auth } from "@/lib/auth";
import { parseOrganizationInput } from "@/lib/organization-input.mjs";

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
  return Boolean(
    expectedOrigin && request.headers.get("origin") === expectedOrigin,
  );
}

export async function GET(request: Request): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return Response.json(
      { message: "Sign in to view your organizations." },
      { status: 401, headers: privateHeaders },
    );
  }

  const organizations = await auth.api.listOrganizations({
    headers: request.headers,
  });

  // Return organization metadata only. Memberships and invitations stay on
  // their dedicated, permission-checked Better Auth endpoints.
  return Response.json(
    organizations.map((organization) => ({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      createdAt: organization.createdAt,
    })),
    { headers: privateHeaders },
  );
}

export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginMutation(request)) {
    return Response.json(
      { message: "This organization request is not allowed." },
      { status: 403, headers: privateHeaders },
    );
  }

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return Response.json(
      { message: "Sign in before creating an organization." },
      { status: 401, headers: privateHeaders },
    );
  }

  const payload: unknown = await request.json().catch(() => null);
  const parsed = parseOrganizationInput(payload);
  if (!parsed.success) {
    return Response.json(
      { message: parsed.message },
      { status: 400, headers: privateHeaders },
    );
  }

  try {
    // This is Better Auth's trusted server-only provisioning form. Do not
    // pass request headers here: userId is the id resolved from the valid
    // cookie session above, never a caller-controlled payload field.
    const organization = await auth.api.createOrganization({
      body: {
        ...parsed.data,
        userId: session.user.id,
      },
    });

    return Response.json(
      {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        createdAt: organization.createdAt,
      },
      { status: 201, headers: privateHeaders },
    );
  } catch (error) {
    if (
      error instanceof APIError &&
      error.body?.code === "ORGANIZATION_ALREADY_EXISTS"
    ) {
      return Response.json(
        { message: "That organization slug is already in use." },
        { status: 409, headers: privateHeaders },
      );
    }

    return Response.json(
      { message: "The organization could not be created." },
      { status: 500, headers: privateHeaders },
    );
  }
}
