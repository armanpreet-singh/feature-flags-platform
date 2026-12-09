/**
 * Stub delivery is only safe on loopback. The supported pnpm wrappers use
 * this helper before spawning Next.js and fail closed for hosted stub origins.
 */
import { getLoopbackWebHost } from "./web-origin.mjs";

export function getWebStartHost(configuration = process.env) {
  const developmentOrTest =
    configuration.NODE_ENV === "development" ||
    configuration.NODE_ENV === "test";
  const localDevelopment = developmentOrTest
    ? getLoopbackWebHost(configuration.BETTER_AUTH_URL)
    : null;
  const isolatedGitHubActionsStub =
    configuration.ORGANIZATION_INVITATION_EMAIL_MODE === "stub" &&
    configuration.NODE_ENV === "production" &&
    configuration.CI === "true" &&
    configuration.GITHUB_ACTIONS === "true" &&
    Boolean(
      configuration.GITHUB_RUN_ID &&
      configuration.GITHUB_WORKFLOW &&
      configuration.GITHUB_JOB &&
      configuration.RUNNER_NAME
    ) &&
    configuration.ORGANIZATION_INVITATION_RESEND_CI_STUB_CONFIRMED === "true";

  if (
    configuration.ORGANIZATION_INVITATION_EMAIL_MODE === "stub" &&
    !localDevelopment &&
    !isolatedGitHubActionsStub
  ) {
    throw new Error("Stub invitation delivery requires a loopback development/test origin or isolated GitHub Actions CI.");
  }

  return localDevelopment ??
    (developmentOrTest || isolatedGitHubActionsStub ? "127.0.0.1" : "0.0.0.0");
}
