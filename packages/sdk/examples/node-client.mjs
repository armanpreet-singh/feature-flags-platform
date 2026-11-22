import { pathToFileURL } from "node:url";

import { createFeatureFlagsClient, FeatureFlagsError } from "../dist/index.js";

const DEFAULT_TIMEOUT_MS = 5_000;

function requiredEnvironmentValue(environment, name) {
  const value = environment[name];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${name} must be set to run the SDK example.`);
  }
  if (value.trim() !== value) {
    throw new Error(`${name} must not include leading or trailing whitespace.`);
  }
  return value;
}

function readBoolean(environment, name, fallback) {
  const value = environment[name];
  if (value === undefined || value.length === 0) return fallback;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new Error(`${name} must be either true or false.`);
}

function readTimeout(environment) {
  const value = environment.FEATURE_FLAGS_TIMEOUT_MS;
  if (value === undefined || value.length === 0) return DEFAULT_TIMEOUT_MS;
  const timeoutMs = Number(value);
  if (
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 120_000
  ) {
    throw new Error("FEATURE_FLAGS_TIMEOUT_MS must be an integer from 1 to 120000.");
  }
  return timeoutMs;
}

/**
 * Run one real evaluation using environment variables.
 *
 * Exported separately so CI can exercise the example with a deterministic
 * Fetch implementation; direct CLI execution uses the runtime Fetch API.
 */
export async function runExample(environment = process.env) {
  const apiUrl = requiredEnvironmentValue(environment, "FEATURE_FLAGS_API_URL");
  const credential = requiredEnvironmentValue(
    environment,
    "FEATURE_FLAGS_EVALUATION_CREDENTIAL",
  );
  const flagKey = requiredEnvironmentValue(environment, "FEATURE_FLAGS_FLAG_KEY");
  const userId = requiredEnvironmentValue(environment, "FEATURE_FLAGS_USER_ID");
  const defaultValue = readBoolean(environment, "FEATURE_FLAGS_DEFAULT", false);
  const timeoutMs = readTimeout(environment);

  const client = createFeatureFlagsClient({ apiUrl, credential });
  const enabled = await client.evaluateBoolean(
    flagKey,
    { userId },
    defaultValue,
    { timeoutMs },
  );

  return { flagKey, enabled };
}

async function main() {
  try {
    const result = await runExample();
    console.log(`Feature flag "${result.flagKey}" evaluated to ${result.enabled}.`);
  } catch (error) {
    if (error instanceof FeatureFlagsError) {
      const metadata = [
        `code=${error.code}`,
        ...(error.status === undefined ? [] : [`status=${error.status}`]),
        ...(error.retryAfterMs === undefined
          ? []
          : [`retryAfterMs=${error.retryAfterMs}`]),
      ];
      console.error(`Feature flag evaluation failed (${metadata.join(", ")}).`);
    } else if (error instanceof Error) {
      console.error(error.message);
    } else {
      console.error("Feature flag evaluation failed due to an unknown error.");
    }
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main();
}
