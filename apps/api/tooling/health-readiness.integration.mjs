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
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(
        `API process exited before listening. stdout:\n${getOutput().stdout}\nstderr:\n${getOutput().stderr}`,
      );
    }

    try {
      const response = await fetch(`${baseUrl}/health`);
      if (response.ok) return;
    } catch {
      // The API may still be starting. Retry without failing the test.
    }
    await delay(100);
  }

  const output = getOutput();
  throw new Error(
    `API did not become ready. stdout:\n${output.stdout}\nstderr:\n${output.stderr}`,
  );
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

    const livenessResponse = await fetch(`${baseUrl}/health`);
    assert.equal(livenessResponse.status, 200);
    assert.deepEqual(await livenessResponse.json(), { status: "ok" });

    const readinessResponse = await fetch(`${baseUrl}/health/ready`, {
      headers: { "x-request-id": "obs-002-readiness-001" },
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
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      await new Promise((resolve) => child.once("exit", resolve));
    }
  }
});
