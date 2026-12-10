/**
 * Stub delivery is only safe on loopback. The supported pnpm wrappers use
 * this helper before spawning Next.js and fail closed for hosted stub origins.
 */
import { getLoopbackWebHost } from "./web-origin.mjs";

export function isLoopbackWebServerInvocation(argv = process.argv) {
  if (!Array.isArray(argv)) return false;
  let hostname = null;
  for (let index = 2; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--hostname" || argument === "-H") {
      hostname = argv[index + 1] ?? null;
      index += 1;
    } else if (argument.startsWith("--hostname=")) {
      hostname = argument.slice("--hostname=".length);
    } else if (argument.startsWith("-H=")) {
      hostname = argument.slice(3);
    }
  }
  if (!hostname) return false;
  const normalized = hostname.startsWith("[") && hostname.endsWith("]")
    ? hostname.slice(1, -1)
    : hostname;
  const origin = normalized.includes(":")
    ? "http://[" + normalized + "]:3000"
    : "http://" + normalized + ":3000";
  return getLoopbackWebHost(origin) !== null;
}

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
