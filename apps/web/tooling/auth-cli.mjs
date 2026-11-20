import { spawn } from "node:child_process";

import { resolveAuthCliEnvironment } from "./auth-cli-environment.mjs";

const commandArguments = process.argv.slice(2);
if (commandArguments.length === 0) {
  throw new Error("Provide a Better Auth CLI command.");
}

const cliArguments = [
  "dlx",
  "auth@1.7.25",
  ...commandArguments,
  "--config",
  "./lib/auth-config.ts",
];

if (commandArguments[0] === "migrate") {
  cliArguments.push("--yes");
}

const child = spawn("pnpm", cliArguments, {
  env: resolveAuthCliEnvironment(process.env),
  stdio: "inherit",
  shell: process.platform === "win32",
});

child.on("error", (error) => {
  console.error("Unable to start the pinned Better Auth CLI:", error.message);
  process.exitCode = 1;
});

child.on("exit", (code, signal) => {
  process.exitCode = signal ? 1 : (code ?? 1);
});
