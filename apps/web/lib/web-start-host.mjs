/**
 * Stub delivery is only safe on loopback. This helper is shared with the
 * start script so a stub-enabled web process cannot bind a public interface.
 */
import { getLoopbackWebHost } from "./web-origin.mjs";

export function getWebStartHost(configuration = process.env) {
  const localDevelopment = (
    configuration.NODE_ENV === "development" ||
    configuration.NODE_ENV === "test"
  )
    ? getLoopbackWebHost(configuration.BETTER_AUTH_URL)
    : null;
  const isolatedGitHubActionsStub =
    configuration.ORGANIZATION_INVITATION_EMAIL_MODE === "stub" &&
    configuration.NODE_ENV === "production" &&
    configuration.CI === "true" &&
    configuration.GITHUB_ACTIONS === "true" &&
    configuration.ORGANIZATION_INVITATION_RESEND_CI_STUB_CONFIRMED === "true";

  return localDevelopment ?? (isolatedGitHubActionsStub ? "127.0.0.1" : "0.0.0.0");
}
