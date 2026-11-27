import assert from "node:assert/strict";
import test from "node:test";

import { ApiHttpMetrics } from "../dist/observability/http-metrics.js";

test("records HTTP request counts, duration buckets and active requests", () => {
  let now = 1_000;
  const metrics = new ApiHttpMetrics(() => now);

  const startedAt = metrics.beginRequest();
  assert.match(metrics.renderPrometheus(), /http_server_active_requests 1/);

  now = 1_012;
  metrics.finishRequest(startedAt, "GET", "/health", 200);

  const exposition = metrics.renderPrometheus();
  assert.match(
    exposition,
    /http_server_requests_total\{http_request_method="GET",http_route="\/health",http_response_status_code="200"\} 1/,
  );
  assert.match(
    exposition,
    /http_server_request_duration_seconds_bucket\{http_request_method="GET",http_route="\/health",http_response_status_code="200",le="0.025"\} 1/,
  );
  assert.match(
    exposition,
    /http_server_request_duration_seconds_count\{http_request_method="GET",http_route="\/health",http_response_status_code="200"\} 1/,
  );
  assert.match(exposition, /http_server_active_requests 0/);
});

test("normalizes unknown methods, unmatched routes and invalid status codes", () => {
  let now = 50;
  const metrics = new ApiHttpMetrics(() => now);
  const startedAt = metrics.beginRequest();
  now = 55;
  metrics.finishRequest(startedAt, "TRACE-secret", undefined, 700);

  const exposition = metrics.renderPrometheus();
  assert.match(
    exposition,
    /http_request_method="OTHER",http_route="__unmatched__",http_response_status_code="500"/,
  );
  assert.equal(exposition.includes("TRACE-secret"), false);
});

test("caps total metric-series cardinality and aggregates overflow", () => {
  let now = 0;
  const metrics = new ApiHttpMetrics(() => now);

  for (let index = 0; index < 260; index += 1) {
    const startedAt = metrics.beginRequest();
    now += 1;
    metrics.finishRequest(startedAt, "GET", "/route-" + index, 200);
  }

  const exposition = metrics.renderPrometheus();
  assert.match(
    exposition,
    /http_request_method="OTHER",http_route="__other__",http_response_status_code="0"/,
  );
  assert.equal(
    (exposition.match(/http_server_requests_total\{/g) ?? []).length,
    250,
  );
});


test("cancelled requests leave the active gauge without recording a completed request", () => {
  const metrics = new ApiHttpMetrics(() => 10);
  metrics.beginRequest();
  metrics.cancelRequest();

  const exposition = metrics.renderPrometheus();
  assert.match(exposition, /http_server_active_requests 0/);
  assert.equal(exposition.includes("http_server_requests_total{"), false);
});

test("escapes quotes, backslashes and newlines in Prometheus label values", () => {
  let now = 1_000;
  const metrics = new ApiHttpMetrics(() => now);
  const startedAt = metrics.beginRequest();
  now += 3;
  metrics.finishRequest(startedAt, "GET", '/weird"route\npath\\', 200);

  const expectedRoute = '/weird\\"route\\npath\\\\';
  const exposition = metrics.renderPrometheus();
  assert.ok(
    exposition.includes('http_route="' + expectedRoute + '"'),
    "route labels must escape quote, newline and backslash characters",
  );
});
