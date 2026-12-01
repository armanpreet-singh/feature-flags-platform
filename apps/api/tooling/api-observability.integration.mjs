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

async function waitForRequestLogs(getOutput, requestIds) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const output = getOutput();
    const lines = output.stdout.split(/\r?\n/).filter(Boolean);
    try {
      const records = lines.map((line) => JSON.parse(line));
      const complete = requestIds.every((requestId) =>
        records.some(
          (record) =>
            record.reqId === requestId && record.res?.statusCode === 200,
        ),
      );
      if (complete) return records;
    } catch {
      // A stdout chunk can end part-way through a JSON log line.
    }
    await delay(25);
  }

  const output = getOutput();
  throw new Error(
    `Timed out waiting for structured request logs. stdout:\n${output.stdout}\nstderr:\n${output.stderr}`,
  );
}

test("API emits safe JSON request logs and correlates inbound, generated and returned request IDs", async () => {
  const port = await reservePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ["dist/main.js"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      API_LOG_LEVEL: "info",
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

    const acceptedId = "obs-regression-001";
    const querySecret = "query-value-must-not-be-logged";
    const bearerSecret = "bearer-value-must-not-be-logged";
    const cookieSecret = "cookie-value-must-not-be-logged";

    const acceptedResponse = await fetch(
      `${baseUrl}/health?diagnostic=${querySecret}`,
      {
        headers: {
          "x-request-id": acceptedId,
          authorization: `Bearer ${bearerSecret}`,
          cookie: `session=${cookieSecret}`,
        },
      },
    );
    assert.equal(acceptedResponse.status, 200);
    assert.equal(acceptedResponse.headers.get("x-request-id"), acceptedId);
    assert.deepEqual(await acceptedResponse.json(), { status: "ok" });

    const invalidResponse = await fetch(`${baseUrl}/health`, {
      headers: { "x-request-id": "invalid/request-id" },
    });
    assert.equal(invalidResponse.status, 200);
    const generatedFromInvalid = invalidResponse.headers.get("x-request-id");
    assert.ok(generatedFromInvalid);
    assert.match(
      generatedFromInvalid,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    const renderRequestId = "render-request-001";
    const renderResponse = await fetch(`${baseUrl}/health`, {
      headers: {
        "rndr-id": renderRequestId,
        "x-request-id": "client-request-should-not-win",
      },
    });
    assert.equal(renderResponse.status, 200);
    assert.equal(renderResponse.headers.get("x-request-id"), renderRequestId);

    const missingResponse = await fetch(`${baseUrl}/health`);
    assert.equal(missingResponse.status, 200);
    const generatedForMissing = missingResponse.headers.get("x-request-id");
    assert.ok(generatedForMissing);
    assert.match(
      generatedForMissing,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    assert.notEqual(generatedForMissing, generatedFromInvalid);

    const records = await waitForRequestLogs(getOutput, [
      acceptedId,
      generatedFromInvalid,
      renderRequestId,
      generatedForMissing,
    ]);
    assert.ok(records.length >= 8, "Fastify should emit request and completion records");

    for (const requestId of [
      acceptedId,
      generatedFromInvalid,
      renderRequestId,
      generatedForMissing,
    ]) {
      const correlatedRecords = records.filter(
        (record) => record.reqId === requestId,
      );
      assert.ok(
        correlatedRecords.some(
          (record) =>
            record.req?.method === "GET" &&
            record.req?.url === "/health",
        ),
        `expected allowlisted request fields for ${requestId}`,
      );
      assert.ok(
        correlatedRecords.some((record) => record.res?.statusCode === 200),
        `expected a completed status record for ${requestId}`,
      );
    }

    const serializedLogs = JSON.stringify(records);
    for (const secret of [querySecret, bearerSecret, cookieSecret]) {
      assert.equal(
        serializedLogs.includes(secret),
        false,
        `request log unexpectedly contains ${secret}`,
      );
    }
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      await new Promise((resolve) => child.once("exit", resolve));
    }
  }
});
