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

async function fetchWithTimeout(url, options = {}) {
  return fetch(url, {
    ...options,
    signal: AbortSignal.timeout(1_500),
  });
}

async function waitForApi(child, baseUrl, getOutput) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(
        "API process exited before listening. stdout:\n" +
          getOutput().stdout +
          "\nstderr:\n" +
          getOutput().stderr,
      );
    }

    try {
      const response = await fetchWithTimeout(baseUrl + "/health");
      if (response.ok) { await response.arrayBuffer(); return; }
      await response.arrayBuffer();
    } catch {
      // Keep polling while the application initializes.
    }
    await delay(100);
  }

  throw new Error(
    "API did not become ready. stdout:\n" +
      getOutput().stdout +
      "\nstderr:\n" +
      getOutput().stderr,
  );
}

test("HTTP metrics are opt-in, bearer-protected and use bounded route labels", async () => {
  const port = await reservePort();
  const baseUrl = "http://127.0.0.1:" + port;
  const token = "ci-only-metrics-token-with-at-least-32-chars";
  const requestId = "metrics-request-id-must-not-be-exported";
  const querySecret = "query-secret-must-not-be-exported";
  const bearerSecret = "bearer-secret-must-not-be-exported";
  const child = spawn(process.execPath, ["dist/main.js"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      API_LOG_LEVEL: "silent",
      API_METRICS_ENABLED: "true",
      API_METRICS_TOKEN: token,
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

    const healthResponse = await fetchWithTimeout(
      baseUrl + "/health?private=" + querySecret,
      {
        headers: {
          "x-request-id": requestId,
          authorization: "Bearer " + bearerSecret,
        },
      },
    );
    assert.equal(healthResponse.status, 200);
    assert.deepEqual(await healthResponse.json(), { status: "ok" });

    const unauthorizedResponse = await fetchWithTimeout(baseUrl + "/metrics");
    assert.equal(unauthorizedResponse.status, 401);
    assert.equal(unauthorizedResponse.headers.get("www-authenticate"), "Bearer");
    await unauthorizedResponse.arrayBuffer();

    const invalidTokenResponse = await fetchWithTimeout(baseUrl + "/metrics", {
      headers: { authorization: "Bearer " + "x".repeat(token.length) },
    });
    assert.equal(invalidTokenResponse.status, 401);
    await invalidTokenResponse.arrayBuffer();

    const protectedRouteResponse = await fetchWithTimeout(baseUrl + "/auth/me");
    assert.equal(protectedRouteResponse.status, 401);
    await protectedRouteResponse.arrayBuffer();

    const metricsResponse = await fetchWithTimeout(baseUrl + "/metrics", {
      headers: { authorization: "Bearer " + token },
    });
    assert.equal(metricsResponse.status, 200);
    assert.match(metricsResponse.headers.get("content-type") ?? "", /text\/plain/);
    assert.equal(metricsResponse.headers.get("cache-control"), "no-store");

    const exposition = await metricsResponse.text();
    assert.match(exposition, /# TYPE http_server_requests_total counter/);
    assert.match(
      exposition,
      /http_server_requests_total\{http_request_method="GET",http_route="\/health",http_response_status_code="200"\} 1/,
    );
    assert.match(
      exposition,
      /http_server_requests_total\{http_request_method="GET",http_route="\/auth\/me",http_response_status_code="401"\} 1/,
    );
    assert.match(exposition, /http_server_active_requests 0/);
    assert.equal(exposition.includes('http_route="/metrics"'), false);

    for (const sensitiveValue of [token, requestId, querySecret, bearerSecret]) {
      assert.equal(
        exposition.includes(sensitiveValue),
        false,
        "metrics unexpectedly contain a sensitive request value",
      );
    }
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((resolve) => child.once("exit", resolve));
      child.kill("SIGTERM");
      await Promise.race([
        exited,
        delay(2_000).then(() => {
          if (child.exitCode === null && child.signalCode === null) {
            child.kill("SIGKILL");
          }
        }),
      ]);
    }
  }
});
