import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";

async function reservePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  assert.ok(address && typeof address === "object");
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  return address.port;
}

async function waitForApi(child, baseUrl, getOutput) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(
        `API process exited before listening. stdout:\n${getOutput().stdout}\nstderr:\n${getOutput().stderr}`,
      );
    }

    try {
      const response = await fetch(`${baseUrl}/health`, {
        signal: AbortSignal.timeout(1_000),
      });
      if (response.ok) return;
    } catch {
      // The API may still be starting or a bounded probe request may time out.
    }
    await delay(250);
  }

  const output = getOutput();
  throw new Error(
    `API did not become ready within 30 seconds. stdout:\n${output.stdout}\nstderr:\n${output.stderr}`,
  );
}

async function stopChild(child) {
  await new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }

    child.once("exit", resolve);
    child.kill("SIGTERM");
  });
}

test("real API process reports liveness and PostgreSQL readiness over HTTP", async () => {
  assert.ok(
    process.env.DATABASE_URL,
    "DATABASE_URL must target disposable PostgreSQL for this integration test",
  );
  const port = await reservePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ["dist/main.js"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      API_LOG_LEVEL: "silent",
      AUTH_JWT_ISSUER: "http://127.0.0.1:3000",
      AUTH_JWT_AUDIENCE: "feature-flags-api",
      AUTH_JWKS_URL: "http://127.0.0.1:3000/api/auth/jwks",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const getOutput = () => ({ stdout, stderr });

  try {
    await waitForApi(child, baseUrl, getOutput);

    const livenessResponse = await fetch(`${baseUrl}/health`, {
      signal: AbortSignal.timeout(3_000),
    });
    assert.equal(livenessResponse.status, 200);
    assert.deepEqual(await livenessResponse.json(), { status: "ok" });

    const readinessResponse = await fetch(`${baseUrl}/health/ready`, {
      headers: { "x-request-id": "obs-002-readiness-001" },
      signal: AbortSignal.timeout(3_000),
    });
    assert.equal(readinessResponse.status, 200);
    assert.equal(
      readinessResponse.headers.get("x-request-id"),
      "obs-002-readiness-001",
    );
    const readinessBody = await readinessResponse.text();
    assert.deepEqual(JSON.parse(readinessBody), { status: "ok" });
    assert.equal(readinessBody.includes(process.env.DATABASE_URL), false);
  } finally {
    await stopChild(child);
  }
});
