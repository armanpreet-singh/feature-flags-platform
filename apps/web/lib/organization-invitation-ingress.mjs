import { createHash, timingSafeEqual } from "node:crypto";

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
    suppliedToken.length > 1_024
  ) {
    return false;
  }

  // Compare fixed-length digests so the supplied header length does not reveal
  // the configured secret length through the comparison path.
  const expected = createHash("sha256").update(expectedToken, "utf8").digest();
  const supplied = createHash("sha256").update(suppliedToken, "utf8").digest();
  return timingSafeEqual(expected, supplied);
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
