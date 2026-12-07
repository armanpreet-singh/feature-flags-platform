import assert from "node:assert/strict";
import test from "node:test";
import {
  isPlatformOperator,
  loadOperationsSnapshotData,
  parsePlatformOperatorUserIds,
  parsePrometheusMetrics,
} from "../lib/operations-dashboard-data.mjs";

test("operator allowlist uses exact IDs and ignores duplicates", () => {
  const configured = "user_1, user-2,user_1";
  assert.deepEqual(parsePlatformOperatorUserIds(configured), ["user_1", "user-2"]);
  assert.equal(isPlatformOperator("user_1", configured), true);
  assert.equal(isPlatformOperator("user", configured), false);
  assert.equal(isPlatformOperator("user_2", configured), false);
});

test("malformed or oversized operator allowlists fail closed", () => {
  for (const configured of [
    "",
    "user_1,",
    ",user_1",
    "user_1,  ",
    "user one",
    "user_1\n,user_2",
    "x".repeat(257),
    Array.from({ length: 51 }, (_, index) => "user_" + index).join(","),
  ]) {
    assert.deepEqual(parsePlatformOperatorUserIds(configured), []);
  }
  assert.equal(isPlatformOperator("user_1", "user_1, invalid id"), false);
});

test("aggregates request and 5xx totals without exposing raw labels", () => {
  const exposition = [
    'http_server_requests_total{http_request_method="GET",http_route="/health",http_response_status_code="200"} 90',
    'http_server_requests_total{http_request_method="POST",http_route="/flags/:id",http_response_status_code="503"} 10',
    'http_server_request_duration_seconds_bucket{http_request_method="GET",http_route="/health",http_response_status_code="200",le="0.1"} 70',
    'http_server_request_duration_seconds_bucket{http_request_method="POST",http_route="/flags/:id",http_response_status_code="503",le="0.1"} 5',
    'http_server_request_duration_seconds_bucket{http_request_method="GET",http_route="/health",http_response_status_code="200",le="0.25"} 90',
    'http_server_request_duration_seconds_bucket{http_request_method="POST",http_route="/flags/:id",http_response_status_code="503",le="0.25"} 10',
    'http_server_request_duration_seconds_bucket{http_request_method="GET",http_route="/health",http_response_status_code="200",le="+Inf"} 90',
    'http_server_request_duration_seconds_bucket{http_request_method="POST",http_route="/flags/:id",http_response_status_code="503",le="+Inf"} 10',
    "http_server_active_requests 3",
  ].join("\n");
  const metrics = parsePrometheusMetrics(exposition);
  assert.ok(metrics);
  assert.equal(metrics.requestCount, 100);
  assert.equal(metrics.serverErrorCount, 10);
  assert.equal(metrics.serverErrorRatePercent, 10);
  assert.equal(metrics.activeRequests, 3);
  assert.equal(metrics.estimatedP95UpperBoundSeconds, 0.25);
});

test("estimates p95 from aggregated cumulative histogram buckets", () => {
  const metrics = parsePrometheusMetrics([
    'http_server_requests_total{http_response_status_code="200"} 100',
    'http_server_request_duration_seconds_bucket{le="0.1"} 50',
    'http_server_request_duration_seconds_bucket{le="0.25"} 96',
    'http_server_request_duration_seconds_bucket{le="0.5"} 100',
    'http_server_request_duration_seconds_bucket{le="+Inf"} 100',
  ].join("\n"));
  assert.ok(metrics);
  assert.equal(metrics.estimatedP95UpperBoundSeconds, 0.25);
  assert.equal(metrics.p95AboveHighestBucket, false);
});

test("reports p95 beyond the largest finite bucket", () => {
  const metrics = parsePrometheusMetrics([
    'http_server_requests_total{http_response_status_code="200"} 100',
    'http_server_request_duration_seconds_bucket{le="5"} 90',
    'http_server_request_duration_seconds_bucket{le="+Inf"} 100',
  ].join("\n"));
  assert.ok(metrics);
  assert.equal(metrics.p95AboveHighestBucket, true);
  assert.equal(metrics.estimatedP95UpperBoundSeconds, null);
});

test("empty, malformed and invalid metric samples do not fabricate measurements", () => {
  assert.deepEqual(parsePrometheusMetrics(""), {
    requestCount: 0,
    serverErrorCount: 0,
    serverErrorRatePercent: null,
    estimatedP95UpperBoundSeconds: null,
    p95AboveHighestBucket: false,
    activeRequests: null,
  });
  assert.equal(parsePrometheusMetrics("x".repeat(512 * 1024 + 1)), null);
  const parsed = parsePrometheusMetrics([
    "not prometheus",
    'http_server_requests_total{http_response_status_code="500" } -1',
    'http_server_requests_total{http_response_status_code="500"} NaN',
    "http_server_active_requests 2.5",
  ].join("\n"));
  assert.ok(parsed);
  assert.equal(parsed.requestCount, 0);
  assert.equal(parsed.serverErrorCount, 0);
  assert.equal(parsed.serverErrorRatePercent, null);
  assert.equal(parsed.activeRequests, 2.5);
});

function fakeResponse(status, body, headers = {}) {
  const responseBody = typeof body === "string"
    ? new ReadableStream({
        start(controller) {
          for (let offset = 0; offset < body.length; offset += 64 * 1024) {
            controller.enqueue(new TextEncoder().encode(body.slice(offset, offset + 64 * 1024)));
          }
          controller.close();
        },
      })
    : body instanceof Error
      ? new ReadableStream({ start(controller) { controller.error(body); } })
      : null;
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: new Headers(headers),
    body: responseBody,
    async json() {
      if (body instanceof Error) throw body;
      return body;
    },
  };
}

const OPERATIONS_ORIGIN = "https://api.example.test";
const VALID_METRICS_TOKEN = "m".repeat(40);
const FIXED_OBSERVED_AT = new Date("2026-12-07T14:00:00.000Z");

test("operations snapshot rejects unsafe or incomplete API origins without making requests", async () => {
  const invalidEnvironments = [
    {},
    { FEATURE_FLAGS_API_URL: "not a URL" },
    { FEATURE_FLAGS_API_URL: "https://user:password@api.example.test" },
    { FEATURE_FLAGS_API_URL: "https://api.example.test/private-path" },
    { FEATURE_FLAGS_API_URL: "https://api.example.test?token=secret" },
    { FEATURE_FLAGS_API_URL: "https://api.example.test#fragment" },
    { NODE_ENV: "production", FEATURE_FLAGS_API_URL: "http://api.example.test" },
  ];

  for (const environment of invalidEnvironments) {
    let calls = 0;
    const snapshot = await loadOperationsSnapshotData({
      environment,
      fetchImpl: async () => {
        calls += 1;
        throw new Error("unexpected outbound request");
      },
      now: () => FIXED_OBSERVED_AT,
    });

    assert.equal(calls, 0);
    assert.equal(snapshot.observedAt, FIXED_OBSERVED_AT.toISOString());
    assert.deepEqual(snapshot.liveness, {
      status: "not-configured",
      httpStatus: null,
      latencyMs: null,
    });
    assert.deepEqual(snapshot.readiness, snapshot.liveness);
    assert.deepEqual(snapshot.metrics, { status: "not-configured", values: null });
  }
});

test("operations snapshot keeps the scrape token off health requests and aggregates safe metrics", async () => {
  const calls = [];
  const exposition = [
    'http_server_requests_total{http_response_status_code="200"} 20',
    'http_server_request_duration_seconds_bucket{le="0.1"} 18',
    'http_server_request_duration_seconds_bucket{le="0.25"} 20',
    'http_server_request_duration_seconds_bucket{le="+Inf"} 20',
    "http_server_active_requests 2",
  ].join("\n");

  const snapshot = await loadOperationsSnapshotData({
    environment: {
      NODE_ENV: "test",
      FEATURE_FLAGS_API_URL: OPERATIONS_ORIGIN,
      OPS_DASHBOARD_API_METRICS_TOKEN: VALID_METRICS_TOKEN,
    },
    fetchImpl: async (url, options) => {
      calls.push({ url: new URL(url), options });
      if (new URL(url).pathname === "/health") {
        return fakeResponse(200, { status: "ok" });
      }
      if (new URL(url).pathname === "/health/ready") {
        return fakeResponse(503, { status: "degraded" });
      }
      return fakeResponse(200, exposition, {
        "content-type": "text/plain",
        "content-length": String(exposition.length),
      });
    },
    now: () => FIXED_OBSERVED_AT,
    performanceNow: (() => {
      let tick = 0;
      return () => ++tick;
    })(),
  });

  assert.equal(snapshot.observedAt, FIXED_OBSERVED_AT.toISOString());
  assert.equal(snapshot.liveness.status, "healthy");
  assert.equal(snapshot.liveness.httpStatus, 200);
  assert.equal(snapshot.readiness.status, "unavailable");
  assert.equal(snapshot.readiness.httpStatus, 503);
  assert.deepEqual(snapshot.metrics, {
    status: "available",
    values: {
      requestCount: 20,
      serverErrorCount: 0,
      serverErrorRatePercent: 0,
      estimatedP95UpperBoundSeconds: 0.25,
      p95AboveHighestBucket: false,
      activeRequests: 2,
    },
  });

  assert.equal(calls.length, 3);
  for (const call of calls.filter(({ url }) => url.pathname !== "/metrics")) {
    assert.deepEqual(call.options.headers, { accept: "application/json" });
    assert.equal(call.options.headers.authorization, undefined);
  }
  const metricsCall = calls.find(({ url }) => url.pathname === "/metrics");
  assert.ok(metricsCall);
  assert.deepEqual(metricsCall.options.headers, {
    accept: "text/plain",
    authorization: `Bearer ${VALID_METRICS_TOKEN}`,
  });
  for (const call of calls) {
    assert.equal(call.options.method, "GET");
    assert.equal(call.options.cache, "no-store");
    assert.equal(call.options.redirect, "error");
    assert.ok(call.options.signal instanceof AbortSignal);
  }
  const serialized = JSON.stringify(snapshot);
  assert.equal(serialized.includes(VALID_METRICS_TOKEN), false);
  assert.equal(serialized.includes("api.example.test"), false);
});

test("missing or malformed metrics credentials never trigger a scrape request", async () => {
  for (const token of [undefined, "", "contains spaces", "x".repeat(257)]) {
    const paths = [];
    const snapshot = await loadOperationsSnapshotData({
      environment: {
        FEATURE_FLAGS_API_URL: OPERATIONS_ORIGIN,
        ...(token === undefined ? {} : { OPS_DASHBOARD_API_METRICS_TOKEN: token }),
      },
      fetchImpl: async (url) => {
        paths.push(new URL(url).pathname);
        return fakeResponse(200, { status: "ok" });
      },
      now: () => FIXED_OBSERVED_AT,
    });

    assert.deepEqual(paths.sort(), ["/health", "/health/ready"]);
    assert.deepEqual(snapshot.metrics, { status: "not-configured", values: null });
  }
});

test("operations metrics maps protected endpoint statuses without returning scrape bodies", async () => {
  const cases = [
    [404, "disabled"],
    [401, "unauthorized"],
    [403, "unauthorized"],
    [429, "rate-limited"],
    [503, "unavailable"],
  ];

  for (const [status, expected] of cases) {
    const snapshot = await loadOperationsSnapshotData({
      environment: {
        FEATURE_FLAGS_API_URL: OPERATIONS_ORIGIN,
        OPS_DASHBOARD_API_METRICS_TOKEN: VALID_METRICS_TOKEN,
      },
      fetchImpl: async (url) => {
        if (new URL(url).pathname === "/metrics") {
          return fakeResponse(status, "upstream detail must not escape");
        }
        return fakeResponse(200, { status: "ok" });
      },
      now: () => FIXED_OBSERVED_AT,
    });

    assert.equal(snapshot.metrics.status, expected);
    assert.equal(snapshot.metrics.values, null);
    assert.equal(JSON.stringify(snapshot).includes("upstream detail"), false);
  }
});

test("operations metrics rejects oversized bodies before parsing or returning values", async () => {
  const snapshots = await Promise.all([
    loadOperationsSnapshotData({
      environment: {
        FEATURE_FLAGS_API_URL: OPERATIONS_ORIGIN,
        OPS_DASHBOARD_API_METRICS_TOKEN: VALID_METRICS_TOKEN,
      },
      fetchImpl: async (url) => new URL(url).pathname === "/metrics"
        ? fakeResponse(200, "must not be read", { "content-length": String(512 * 1024 + 1) })
        : fakeResponse(200, { status: "ok" }),
      now: () => FIXED_OBSERVED_AT,
    }),
    loadOperationsSnapshotData({
      environment: {
        FEATURE_FLAGS_API_URL: OPERATIONS_ORIGIN,
        OPS_DASHBOARD_API_METRICS_TOKEN: VALID_METRICS_TOKEN,
      },
      fetchImpl: async (url) => new URL(url).pathname === "/metrics"
        ? fakeResponse(200, "x".repeat(512 * 1024 + 1))
        : fakeResponse(200, { status: "ok" }),
      now: () => FIXED_OBSERVED_AT,
    }),
    loadOperationsSnapshotData({
      environment: {
        FEATURE_FLAGS_API_URL: OPERATIONS_ORIGIN,
        OPS_DASHBOARD_API_METRICS_TOKEN: VALID_METRICS_TOKEN,
      },
      fetchImpl: async (url) => new URL(url).pathname === "/metrics"
        ? fakeResponse(200, Array.from({ length: 20_001 }, () => "x").join("\n"))
        : fakeResponse(200, { status: "ok" }),
      now: () => FIXED_OBSERVED_AT,
    }),
  ]);

  for (const snapshot of snapshots) {
    assert.deepEqual(snapshot.metrics, { status: "invalid-response", values: null });
  }
});

test("operations metrics cancels a chunked oversized body before buffering the full stream", async () => {
  let chunksDelivered = 0;
  let cancelled = false;
  const oversizedResponse = {
    status: 200,
    ok: true,
    headers: new Headers(),
    body: new ReadableStream({
      pull(controller) {
        if (chunksDelivered >= 12) {
          controller.close();
          return;
        }
        chunksDelivered += 1;
        controller.enqueue(new Uint8Array(64 * 1024));
      },
      cancel() {
        cancelled = true;
      },
    }),
  };

  const snapshot = await loadOperationsSnapshotData({
    environment: {
      FEATURE_FLAGS_API_URL: OPERATIONS_ORIGIN,
      OPS_DASHBOARD_API_METRICS_TOKEN: VALID_METRICS_TOKEN,
    },
    fetchImpl: async (url) => new URL(url).pathname === "/metrics"
      ? oversizedResponse
      : fakeResponse(200, { status: "ok" }),
    now: () => FIXED_OBSERVED_AT,
  });

  assert.deepEqual(snapshot.metrics, { status: "invalid-response", values: null });
  assert.equal(cancelled, true);
  assert.ok(chunksDelivered < 12, "the loader should cancel before consuming the entire oversized stream");
});

test("health and metrics transport failures degrade independently to unavailable", async () => {
  const snapshot = await loadOperationsSnapshotData({
    environment: {
      FEATURE_FLAGS_API_URL: OPERATIONS_ORIGIN,
      OPS_DASHBOARD_API_METRICS_TOKEN: VALID_METRICS_TOKEN,
    },
    fetchImpl: async (url) => {
      const path = new URL(url).pathname;
      if (path === "/health" || path === "/metrics") {
        throw new Error("private upstream failure detail");
      }
      return fakeResponse(200, { status: "ok" });
    },
    now: () => FIXED_OBSERVED_AT,
  });

  assert.equal(snapshot.liveness.status, "unavailable");
  assert.equal(snapshot.liveness.httpStatus, null);
  assert.equal(snapshot.readiness.status, "healthy");
  assert.deepEqual(snapshot.metrics, { status: "unavailable", values: null });
  assert.equal(JSON.stringify(snapshot).includes("private upstream"), false);
});
