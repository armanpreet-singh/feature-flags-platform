import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Require the 64-character hexadecimal representation of 32 random bytes.
 * Entropy is a provisioning responsibility: generate the value with a CSPRNG
 * and store it in a protected secret manager; format validation cannot prove it.
 */
export function isValidTrustedInvitationResendIngressToken(expectedToken) {
  if (
    typeof expectedToken !== "string" ||
    !/^[a-f0-9]{64}$/i.test(expectedToken)
  ) {
    return false;
  }

  const normalized = expectedToken.toLowerCase();
  // Diversity only rejects obvious low-entropy placeholders; deployments must
  // still provision this value from 32 CSPRNG bytes in a protected secret store.
  if (new Set(normalized).size < 12) {
    return false;
  }
  if (/^([a-f0-9])\1{63}$/.test(normalized)) {
    return false;
  }

  const ascending = "0123456789abcdef".repeat(4);
  const descending = "fedcba9876543210".repeat(4);
  return normalized !== ascending && normalized !== descending;
}

/**
 * Validate the shared secret injected by the trusted ingress. The proxy must
 * strip any client-supplied header of the same name before setting its own.
 */
export function hasTrustedInvitationResendIngressToken(
  expectedToken,
  suppliedToken,
) {
  if (
    !isValidTrustedInvitationResendIngressToken(expectedToken) ||
    typeof suppliedToken !== "string" ||
    suppliedToken.length > 1_024
  ) {
    return false;
  }

  // Compare fixed-length digests so the supplied header length does not reveal
  // the configured secret length through the comparison path.
  const expected = createHash("sha256").update(expectedToken.toLowerCase(), "utf8").digest();
  const supplied = createHash("sha256").update(suppliedToken.toLowerCase(), "utf8").digest();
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
