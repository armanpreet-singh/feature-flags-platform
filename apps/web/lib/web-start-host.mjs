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
  if (configuration.ORGANIZATION_INVITATION_EMAIL_MODE === "stub" && !localDevelopment) {
    throw new Error("Stub invitation delivery is supported only for a loopback development/test server.");
  }

  return localDevelopment ?? (developmentOrTest ? "127.0.0.1" : "0.0.0.0");
}
