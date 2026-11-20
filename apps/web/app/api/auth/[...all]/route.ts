import { toNextJsHandler } from "better-auth/next-js";

import { auth } from "@/lib/auth";

export const runtime = "nodejs";

const handlers = toNextJsHandler(auth);

export const GET = handlers.GET;

export async function POST(request: Request): Promise<Response> {
  if (new URL(request.url).pathname.endsWith("/organization/invite-member")) {
    const body = await request.clone().json().catch(() => null);
    if (
      typeof body === "object" &&
      body !== null &&
      "resend" in body &&
      body.resend === true
    ) {
      return Response.json(
        { message: "Resending invitations is not supported yet." },
        { status: 400 },
      );
    }
  }

  return handlers.POST(request);
}
