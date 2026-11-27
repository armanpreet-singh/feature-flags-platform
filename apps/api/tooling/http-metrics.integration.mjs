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
  let successfulHealthPolls = 0;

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
      const body = await response.arrayBuffer();
      if (response.ok) {
        successfulHealthPolls += 1;
        return successfulHealthPolls;
      }
      void body;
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

async function stopChild(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;

  // Register the listener before SIGTERM to avoid missing a fast child exit.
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

async function startApi({ metricsEnabled, token, logLevel = "silent" }) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const port = await reservePort();
    const baseUrl = "http://127.0.0.1:" + port;
    const environment = {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      API_LOG_LEVEL: logLevel,
      AUTH_JWT_ISSUER: "http://127.0.0.1:3000",
      AUTH_JWT_AUDIENCE: "feature-flags-api",
      AUTH_JWKS_URL: "http://127.0.0.1:3000/api/auth/jwks",
    };
    delete environment.API_METRICS_ENABLED;
    delete environment.API_METRICS_TOKEN;
    if (metricsEnabled) {
      environment.API_METRICS_ENABLED = "true";
      environment.API_METRICS_TOKEN = token;
    }

    const child = spawn(process.execPath, ["dist/main.js"], {
      cwd: process.cwd(),
      env: environment,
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
      const successfulHealthPolls = await waitForApi(
        child,
        baseUrl,
        getOutput,
      );
      return {
        child,
        baseUrl,
        getOutput,
        successfulHealthPolls,
      };
    } catch (error) {
      await stopChild(child);
      if (
        attempt < 4 &&
        error instanceof Error &&
        error.message.includes("EADDRINUSE")
      ) {
        continue;
      }
      throw error;
    }
  }

  throw new Error("API could not bind an available test port after five attempts.");
}

test("HTTP metrics are opt-in, bearer-protected, rate-limited and bounded", async () => {
  const token = "ci-only-metrics-token-with-at-least-32-chars";
  const requestId = "metrics-request-id-must-not-be-exported";
  const querySecret = "query-secret-must-not-be-exported";
  const bearerSecret = "bearer-secret-must-not-be-exported";
  const api = await startApi({
    metricsEnabled: true,
    token,
    logLevel: "warn",
  });

  try {
    const healthResponse = await fetchWithTimeout(
      api.baseUrl + "/health?private=" + querySecret,
      {
        headers: {
          "x-request-id": requestId,
          authorization: "Bearer " + bearerSecret,
        },
      },
    );
    assert.equal(healthResponse.status, 200);
    assert.deepEqual(await healthResponse.json(), { status: "ok" });

    const unauthorizedResponse = await fetchWithTimeout(api.baseUrl + "/metrics");
    assert.equal(unauthorizedResponse.status, 401);
    assert.equal(
      unauthorizedResponse.headers.get("www-authenticate"),
      "Bearer",
    );
    await unauthorizedResponse.arrayBuffer();

    const protectedRouteResponse = await fetchWithTimeout(
      api.baseUrl + "/auth/me",
    );
    assert.equal(protectedRouteResponse.status, 401);
    await protectedRouteResponse.arrayBuffer();

    // Reach the generic warning threshold without exceeding the scrape budget.
    for (let index = 0; index < 8; index += 1) {
      const response = await fetchWithTimeout(api.baseUrl + "/metrics");
      assert.equal(response.status, 401);
      await response.arrayBuffer();
    }

    const invalidTokenResponse = await fetchWithTimeout(
      api.baseUrl + "/metrics",
      {
        headers: {
          authorization: "Bearer " + "x".repeat(token.length),
        },
      },
    );
    assert.equal(invalidTokenResponse.status, 401);
    await invalidTokenResponse.arrayBuffer();

    const metricsResponse = await fetchWithTimeout(api.baseUrl + "/metrics", {
      headers: { authorization: "Bearer " + token },
    });
    assert.equal(metricsResponse.status, 200);
    assert.match(
      metricsResponse.headers.get("content-type") ?? "",
      /text\/plain/,
    );
    assert.equal(metricsResponse.headers.get("cache-control"), "no-store");

    const exposition = await metricsResponse.text();
    assert.match(exposition, /# TYPE http_server_requests_total counter/);
    const expectedHealthRequests = api.successfulHealthPolls + 1;
    assert.ok(
      exposition.includes(
        'http_server_requests_total{http_request_method="GET",http_route="/health",http_response_status_code="200"} ' +
          expectedHealthRequests,
      ),
      "startup readiness polls and the explicit liveness request should both be counted",
    );
    assert.ok(
      exposition.includes(
        'http_server_requests_total{http_request_method="GET",http_route="/auth/me",http_response_status_code="401"} 1',
      ),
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

    // Pino may flush to either captured stream after the request resolves.
    // Wait briefly for the expected structured warning rather than racing the
    // logger destination; the warning must remain generic and contain no secrets.
    const warningDeadline = Date.now() + 1_000;
    let capturedOutput = "";
    while (Date.now() < warningDeadline) {
      const output = api.getOutput();
      capturedOutput = output.stdout + "\n" + output.stderr;
      if (capturedOutput.includes("Repeated unauthorized metrics scrapes rejected")) {
        break;
      }
      await delay(10);
    }

    const warningCount = (
      capturedOutput.match(
        /Repeated unauthorized metrics scrapes rejected/g,
      ) ?? []
    ).length;
    assert.equal(warningCount, 1);
    assert.equal(capturedOutput.includes(token), false);
    assert.equal(capturedOutput.includes(bearerSecret), false);

    // The first ten attempts plus the valid scrape consumed eleven of sixty
    // requests. Consume the remaining budget, then verify the 61st is denied.
    for (let index = 0; index < 49; index += 1) {
      const response = await fetchWithTimeout(api.baseUrl + "/metrics");
      assert.equal(response.status, 401);
      await response.arrayBuffer();
    }

    const rateLimitedResponse = await fetchWithTimeout(
      api.baseUrl + "/metrics",
    );
    assert.equal(rateLimitedResponse.status, 429);
    assert.ok(Number(rateLimitedResponse.headers.get("retry-after")) >= 1);
    await rateLimitedResponse.arrayBuffer();
  } finally {
    await stopChild(api.child);
  }
});

test("the metrics endpoint is absent when opt-in is disabled by default", async () => {
  const api = await startApi({ metricsEnabled: false });

  try {
    const response = await fetchWithTimeout(api.baseUrl + "/metrics");
    assert.equal(response.status, 404);
    await response.arrayBuffer();
  } finally {
    await stopChild(api.child);
  }
});
