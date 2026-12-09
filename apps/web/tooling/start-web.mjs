import { spawn } from "node:child_process";
import { resolve } from "node:path";

import { getWebStartHost } from "../lib/web-start-host.mjs";

const host = getWebStartHost();
const port = process.env.PORT ?? "3000";
const nextCli = resolve("node_modules/next/dist/bin/next");
const child = spawn(
  process.execPath,
  [nextCli, "start", "--hostname", host, "--port", port],
  { stdio: "inherit" },
);

let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    child.kill(signal);
  });
}

child.on("error", (error) => {
  process.stderr.write(`Failed to start Next.js: ${error.message}\n`);
  process.exitCode = 1;
});

child.on("exit", (code, signal) => {
  if (signal && !stopping) {
    process.kill(process.pid, signal);
    return;
  }
  process.exitCode = code ?? (signal ? 1 : 0);
});
