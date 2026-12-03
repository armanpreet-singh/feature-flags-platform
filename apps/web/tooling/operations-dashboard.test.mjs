import assert from "node:assert/strict";
import test from "node:test";
import {
  isPlatformOperator,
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
