import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const requireNext = createRequire(new URL("../node_modules/next/package.json", import.meta.url));
const { loadEnvConfig } = requireNext("@next/env");

import { getWebStartHost } from "../lib/web-start-host.mjs";

const command = process.argv[2] === "dev" ? "dev" : "start";
// Match Next.js environment-file loading before making a bind/security decision.
// Existing process.env values retain precedence over .env.local/.env files.
loadEnvConfig(process.cwd(), command === "dev");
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
    "Refusing to start stub invitation delivery without an approved loopback/GitHub Actions bind.\n",
  );
  process.exit(1);
}
const nextCli = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
const nextArguments = [nextCli, command, "--hostname", host, "--port", port];

if (process.env.FEATURE_FLAGS_WEB_START_DRY_RUN === "true") {
  // Safe wrapper diagnostics for CI contract tests; this path never spawns Next.js.
  const dryRunRecord = JSON.stringify({
    host,
    args: nextArguments.slice(1),
    wrapperConfirmed: true,
  }) + String.fromCharCode(10);
  await new Promise((resolve) => process.stdout.write(dryRunRecord, resolve));
  process.exit(0);
}

const child = spawn(process.execPath, nextArguments, {
  stdio: "inherit",
  env: {
    ...process.env,
    FEATURE_FLAGS_WEB_START_WRAPPER_CONFIRMED: "true",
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
