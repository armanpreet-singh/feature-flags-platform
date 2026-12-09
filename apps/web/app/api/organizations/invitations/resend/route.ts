import {
  OrganizationInvitationResendError,
  organizationInvitationResendEnabled,
  organizationInvitationResendIngressRequired,
  resendPendingOrganizationInvitation,
} from "@/lib/auth";
import { organizationInvitationResendIngressToken } from "@/lib/auth-config";
import { isOrganizationInvitationResendIngressAuthorized } from "@/lib/organization-invitation-ingress.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const privateHeaders = { "Cache-Control": "private, no-store" };

const MAX_REQUEST_BODY_BYTES = 1_024;
const MAX_REQUEST_BODY_READ_MS = 5_000;

let lastWarnedPublicOriginConfiguration: string | null = null;

function configuredPublicOrigin(): string | null {
  const value = process.env.BETTER_AUTH_URL;
  if (!value) {
    if (lastWarnedPublicOriginConfiguration !== "<missing>") {
      console.warn("Invitation resend route has no configured public origin.");
      lastWarnedPublicOriginConfiguration = "<missing>";
    }
    return null;
  }
  try {
    const parsed = new URL(value);
    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      !parsed.origin ||
      parsed.origin === "null"
    ) {
      throw new Error("Invalid resend origin.");
    }
    lastWarnedPublicOriginConfiguration = null;
    return parsed.origin;
  } catch {
    if (lastWarnedPublicOriginConfiguration !== value) {
      console.warn("Invitation resend route public origin is invalid.");
      lastWarnedPublicOriginConfiguration = value;
    }
    return null;
  }
}

function isSameOriginMutation(request: Request): boolean {
  const expectedOrigin = configuredPublicOrigin();
  let requestOrigin: string;
  try {
    requestOrigin = new URL(request.url).origin;
  } catch {
    return false;
  }

  // Browser CSRF boundary only: compare the browser-supplied Origin and the
  // framework-derived request URL with the configured origin. This is not
  // authentication or client-IP proof; real delivery also requires ingress proof.
  return Boolean(
    expectedOrigin &&
    requestOrigin === expectedOrigin &&
    request.headers.get("origin") === expectedOrigin,
  );
}

type ParsedRequestBody =
  | { readonly kind: "ok"; readonly value: unknown }
  | { readonly kind: "too_large" }
  | { readonly kind: "timeout" }
  | { readonly kind: "invalid" };

class RequestBodyReadTimeoutError extends Error {
  constructor() {
    super("Invitation request body read timed out.");
    this.name = "RequestBodyReadTimeoutError";
  }
}

async function readBoundedJson(request: Request): Promise<ParsedRequestBody> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && /^\d+$/.test(declaredLength) &&
      Number(declaredLength) > MAX_REQUEST_BODY_BYTES) {
    return { kind: "too_large" };
  }
  if (!request.body) return { kind: "invalid" };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let readTimeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const readDeadline = new Promise<never>((_, reject) => {
      readTimeout = setTimeout(
        () => reject(new RequestBodyReadTimeoutError()),
        MAX_REQUEST_BODY_READ_MS,
      );
    });
    while (true) {
      const pendingRead = reader.read();
      // The read may reject after the deadline wins. Attach a handler now so
      // cancellation cannot produce a late unhandled rejection.
      void pendingRead.catch(() => undefined);
      const { done, value } = await Promise.race([pendingRead, readDeadline]);
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_REQUEST_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return { kind: "too_large" };
      }
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    return error instanceof RequestBodyReadTimeoutError
      ? { kind: "timeout" }
      : { kind: "invalid" };
  } finally {
    if (readTimeout !== undefined) {
      clearTimeout(readTimeout);
    }
    try {
      reader.releaseLock();
    } catch {
      // A timeout/size cancellation may already have released the stream lock.
    }
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { kind: "ok", value: JSON.parse(source) as unknown };
  } catch {
    return { kind: "invalid" };
  }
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

function unreachableResendErrorCode(code: never): Response {
  void code;
  return Response.json(
    { message: "The invitation could not be resent." },
    { status: 503, headers: privateHeaders },
  );
}

function resendErrorResponse(error: OrganizationInvitationResendError): Response {
  switch (error.code) {
    case "unauthenticated":
      return Response.json(
        { message: "Sign in before resending an invitation." },
        { status: 401, headers: privateHeaders },
      );
    case "not_authorized":
    case "no_active_organization":
      return Response.json(
        { message: "Your active organization role cannot resend invitations." },
        { status: 403, headers: privateHeaders },
      );
    case "auth_unavailable":
    case "delivery_disabled":
      return Response.json(
        { message: "Invitation management is temporarily unavailable." },
        { status: 503, headers: privateHeaders },
      );
    case "resend_capacity":
      return Response.json(
        { message: "Invitation resend is temporarily at capacity. Try again later." },
        {
          status: 503,
          headers: {
            ...privateHeaders,
            "Retry-After": String(error.retryAfterSeconds ?? 5),
          },
        },
      );
    case "delivery_accepted_unreconciled":
      return Response.json(
        { message: "The invitation email provider accepted the resend, but its updated expiry could not be confirmed. Refresh before retrying." },
        { status: 503, headers: privateHeaders },
      );
    case "delivery_accepted_not_pending":
      return Response.json(
        { message: "The invitation is no longer pending. The email provider may already have accepted this resend; refresh the invitation list before taking further action." },
        { status: 409, headers: privateHeaders },
      );
    case "rate_limited":
      return Response.json(
        { message: "You have reached this service instance's hourly invitation resend attempt limit. Try again later." },
        {
          status: 429,
          headers: {
            ...privateHeaders,
            "Retry-After": String(error.retryAfterSeconds ?? 3_600),
          },
        },
      );
    case "not_found":
      return Response.json(
        { message: "The invitation could not be found in the active organization." },
        { status: 404, headers: privateHeaders },
      );
    case "expired":
      return Response.json(
        { message: "Expired invitations cannot be resent. Create a new invitation instead." },
        { status: 409, headers: privateHeaders },
      );
    case "not_pending":
      return Response.json(
        { message: "Only pending invitations can be resent." },
        { status: 409, headers: privateHeaders },
      );
    case "delivery_failed":
      return Response.json(
        { message: "Invitation email delivery failed. The existing invitation remains unchanged." },
        { status: 502, headers: privateHeaders },
      );
  }

  return unreachableResendErrorCode(error.code);
}

export async function POST(request: Request): Promise<Response> {
  if (!organizationInvitationResendEnabled) {
    return Response.json(
      { message: "Invitation management is temporarily unavailable." },
      { status: 503, headers: privateHeaders },
    );
  }

  // For real Resend mode, accept traffic only from the trusted ingress. The
  // proxy must strip client-supplied copies of this header and inject the secret.
  if (
    organizationInvitationResendIngressRequired &&
    !isOrganizationInvitationResendIngressAuthorized({
      required: organizationInvitationResendIngressRequired,
      expectedToken: organizationInvitationResendIngressToken,
      suppliedToken: request.headers.get("x-organization-invitation-resend-ingress"),
    })
  ) {
    return Response.json(
      { message: "This invitation request is not allowed." },
      { status: 403, headers: privateHeaders },
    );
  }

  if (!isSameOriginMutation(request)) {
    return Response.json(
      { message: "This invitation request is not allowed." },
      { status: 403, headers: privateHeaders },
    );
  }

  const contentType = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (contentType !== "application/json") {
    return Response.json(
      { message: "The invitation request must use application/json." },
      { status: 415, headers: privateHeaders },
    );
  }

  const parsedBody = await readBoundedJson(request);
  if (parsedBody.kind === "too_large") {
    return Response.json(
      { message: "The invitation request is too large." },
      { status: 413, headers: privateHeaders },
    );
  }
  if (parsedBody.kind === "timeout") {
    return Response.json(
      { message: "The invitation request body was not received in time." },
      { status: 408, headers: privateHeaders },
    );
  }
  if (parsedBody.kind !== "ok") {
    return Response.json(
      { message: "A valid invitation identifier is required." },
      { status: 400, headers: privateHeaders },
    );
  }
  const invitationId = parseInvitationId(parsedBody.value);
  if (!invitationId) {
    return Response.json(
      { message: "A valid invitation identifier is required." },
      { status: 400, headers: privateHeaders },
    );
  }

  try {
    const result = await resendPendingOrganizationInvitation(request.headers, invitationId);
    return Response.json(
      { expiresAt: result.expiresAt.toISOString(), resent: result.resent },
      { headers: privateHeaders },
    );
  } catch (error) {
    if (error instanceof OrganizationInvitationResendError) {
      return resendErrorResponse(error);
    }
    return Response.json(
      { message: "The invitation could not be resent. Refresh and try again." },
      { status: 503, headers: privateHeaders },
    );
  }
}
