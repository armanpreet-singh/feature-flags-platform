/**
 * Stub delivery is only safe on loopback. This helper is shared with the
 * start script so a stub-enabled web process cannot bind a public interface.
 */
function isLoopbackWebOrigin(value) {
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.replace(/^\\[|\\]$/g, "");
    return (
      ["http:", "https:"].includes(parsed.protocol) &&
      ["localhost", "127.0.0.1", "::1"].includes(host)
    );
  } catch {
    return false;
  }
}

export function getWebStartHost(configuration = process.env) {
  const localStub =
    configuration.ORGANIZATION_INVITATION_EMAIL_MODE === "stub" &&
    (configuration.NODE_ENV === "development" || configuration.NODE_ENV === "test") &&
    isLoopbackWebOrigin(configuration.BETTER_AUTH_URL);
  const isolatedGitHubActionsStub =
    configuration.ORGANIZATION_INVITATION_EMAIL_MODE === "stub" &&
    configuration.NODE_ENV === "production" &&
    configuration.CI === "true" &&
    configuration.GITHUB_ACTIONS === "true" &&
    configuration.ORGANIZATION_INVITATION_RESEND_CI_STUB_CONFIRMED === "true";

  return localStub || isolatedGitHubActionsStub ? "127.0.0.1" : "0.0.0.0";
}
