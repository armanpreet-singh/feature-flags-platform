import { timingSafeEqual } from "node:crypto";

/**
 * Validate the shared secret injected by the trusted ingress. The proxy must
 * strip any client-supplied header of the same name before setting its own.
 */
export function hasTrustedInvitationResendIngressToken(
  expectedToken,
  suppliedToken,
) {
  if (
    typeof expectedToken !== "string" ||
    expectedToken.length < 32 ||
    expectedToken.trim() !== expectedToken ||
    typeof suppliedToken !== "string" ||
    suppliedToken.length !== expectedToken.length
  ) {
    return false;
  }

  const expected = Buffer.from(expectedToken, "utf8");
  const supplied = Buffer.from(suppliedToken, "utf8");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}


/**
 * Stub mode is intentionally exempt because it is restricted to local test
 * adapters and isolated GitHub Actions. Real provider mode requires proof.
 */
export function isOrganizationInvitationResendIngressAuthorized({
  required,
  expectedToken,
  suppliedToken,
}) {
  return !required ||
    hasTrustedInvitationResendIngressToken(expectedToken, suppliedToken);
}
