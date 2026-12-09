import { hasTrustedInvitationResendIngressToken } from "./organization-invitation-ingress.mjs";

export function evaluateOrganizationInvitationResendPreflight({
  enabled,
  ingressRequired,
  expectedIngressToken,
  suppliedIngressToken,
  expectedOrigin,
  requestUrl,
  originHeader,
  contentType,
}) {
  if (!enabled) {
    return { allowed: false, kind: "disabled", status: 503 };
  }

  if (
    ingressRequired &&
    !hasTrustedInvitationResendIngressToken(expectedIngressToken, suppliedIngressToken)
  ) {
    return { allowed: false, kind: "ingress", status: 403 };
  }

  let requestOrigin;
  try {
    requestOrigin = new URL(requestUrl).origin;
  } catch {
    return { allowed: false, kind: "origin", status: 403 };
  }

  if (
    typeof expectedOrigin !== "string" ||
    requestOrigin !== expectedOrigin ||
    originHeader !== expectedOrigin
  ) {
    return { allowed: false, kind: "origin", status: 403 };
  }

  if (contentType !== "application/json") {
    return { allowed: false, kind: "content_type", status: 415 };
  }

  return { allowed: true, kind: "ok", status: 200 };
}
