import { spawn } from "node:child_process";
import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

// Resolve Next's real package path before loading its @next/env dependency.
// This follows pnpm's virtual-store dependency links instead of the workspace
// symlink, which is important in frozen-install CI environments.
const nextPackagePath = realpathSync(
  fileURLToPath(new URL("../node_modules/next/package.json", import.meta.url)),
);
const requireNext = createRequire(nextPackagePath);
const { loadEnvConfig } = requireNext("@next/env");

import { getLoopbackWebHost } from "../lib/web-origin.mjs";
import { getWebStartHost } from "../lib/web-start-host.mjs";

const wrapperArguments = process.argv.slice(2);
if (
  wrapperArguments.length > 1 ||
  (wrapperArguments.length === 1 && !["dev", "start"].includes(wrapperArguments[0]))
) {
  process.stderr.write("Usage: node tooling/start-web.mjs [dev|start]\n");
  process.exit(2);
}
const command = wrapperArguments[0] ?? "start";
const webRoot = fileURLToPath(new URL("../", import.meta.url));
// Resolve environment files and child-process cwd from this wrapper, not the
// caller's shell directory, so direct invocation behaves like the package script.
loadEnvConfig(webRoot, command === "dev");
const port = process.env.PORT ?? "3000";
if (!/^[0-9]+$/.test(port) || Number(port) < 1 || Number(port) > 65_535) {
  process.stderr.write("Invalid PORT: expected an integer from 1 through 65535.\n");
  process.exit(1);
}
let host;
try {
  host = getWebStartHost({
    ...process.env,
    NODE_ENV: command === "dev" ? "development" : process.env.NODE_ENV,
  });
} catch {
  process.stderr.write(
    "Refusing to start stub invitation delivery outside a loopback development/test server.\n",
  );
  process.exit(1);
}
const nextCli = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
const nextArguments = [nextCli, command, "--hostname", host, "--port", port];
const stubMode = process.env.ORGANIZATION_INVITATION_EMAIL_MODE === "stub";
const loopbackBound = getLoopbackWebHost(process.env.BETTER_AUTH_URL) === host;
const wrapperConfirmed = stubMode && loopbackBound;

if (process.env.FEATURE_FLAGS_WEB_START_DRY_RUN === "true") {
  const verifiedGitHubRunner =
    process.env.CI === "true" &&
    process.env.GITHUB_ACTIONS === "true" &&
    Boolean(
      process.env.GITHUB_RUN_ID &&
      process.env.GITHUB_WORKFLOW &&
      process.env.GITHUB_JOB &&
      process.env.RUNNER_NAME
    );
  if (
    !verifiedGitHubRunner ||
    (
      command === "start" &&
      process.env.NODE_ENV === "production" &&
      (
        process.env.ORGANIZATION_INVITATION_EMAIL_MODE !== "stub" ||
        process.env.ORGANIZATION_INVITATION_RESEND_CI_STUB_CONFIRMED !== "true"
      )
    )
  ) {
    process.stderr.write(
      "Refusing to run the web-start dry run outside confirmed GitHub Actions CI." +
        String.fromCharCode(10),
    );
    process.exit(1);
  }
  // Safe wrapper diagnostics for CI contract tests; this path never spawns Next.js.
  const dryRunRecord = JSON.stringify({
    host,
    args: nextArguments.slice(1),
    stubMode,
    loopbackBound,
    wrapperConfirmed,
  }) + String.fromCharCode(10);
  await new Promise((resolve) => process.stdout.write(dryRunRecord, resolve));
  process.exit(0);
}

const child = spawn(process.execPath, nextArguments, {
  cwd: webRoot,
  stdio: "inherit",
  env: {
    ...process.env,
    // Next may move route handlers into workers whose process.argv omits
    // --hostname. Pass the wrapper's validated loopback decision explicitly.
    FEATURE_FLAGS_WEB_START_WRAPPER_CONFIRMED: wrapperConfirmed ? "true" : "false",
  },
});

let stopping = false;
let forceKillTimer;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (stopping) {
      child.kill("SIGKILL");
      return;
    }
    stopping = true;
    child.kill(signal);
    forceKillTimer = setTimeout(() => child.kill("SIGKILL"), 10_000);
    forceKillTimer.unref();
  });
}

child.on("error", (error) => {
  process.stderr.write(`Failed to start Next.js: ${error.message}\n`);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  if (forceKillTimer !== undefined) clearTimeout(forceKillTimer);
  if (signal && !stopping) {
    process.kill(process.pid, signal);
    return;
  }
  process.exitCode = code ?? (signal ? 1 : 0);
});
