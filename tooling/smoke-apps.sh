#!/usr/bin/env bash
set -euo pipefail

API_PORT=4318
WEB_PORT=4317
API_LOG=/tmp/feature-flags-api-smoke.log
WEB_LOG=/tmp/feature-flags-web-smoke.log
API_RESPONSE=/tmp/feature-flags-api-health.json
WEB_RESPONSE=/tmp/feature-flags-web-home.html

node --input-type=module <<'NODE'
import assert from "node:assert/strict";

const { loadEnvironment } = await import("./apps/api/dist/config/environment.js");
const authEnvironment = {
  DATABASE_URL:
    process.env.DATABASE_URL ??
    "postgresql://feature_flags:smoke-only@127.0.0.1:5432/feature_flags",
  AUTH_JWKS_URL: "http://127.0.0.1:3000/api/auth/jwks",
  AUTH_JWT_ISSUER: "http://127.0.0.1:3000",
  AUTH_JWT_AUDIENCE: "feature-flags-api",
};

assert.equal(loadEnvironment(authEnvironment).port, 4000);
assert.equal(loadEnvironment({ ...authEnvironment, PORT: "4321" }).port, 4321);
assert.throws(
  () => loadEnvironment({ ...authEnvironment, PORT: "not-a-port" }),
  (error) =>
    error instanceof Error &&
    error.message.includes("PORT") &&
    !error.message.includes("not-a-port"),
);
assert.throws(
  () => loadEnvironment({}),
  (error) =>
    error instanceof Error &&
    error.message.includes("AUTH_JWKS_URL") &&
    error.message.includes("AUTH_JWT_ISSUER") &&
    error.message.includes("AUTH_JWT_AUDIENCE"),
);
NODE

(
  cd apps/api
  PORT="$API_PORT" \
    AUTH_JWKS_URL="http://127.0.0.1:3000/api/auth/jwks" \
    AUTH_JWT_ISSUER="http://127.0.0.1:3000" \
    AUTH_JWT_AUDIENCE="feature-flags-api" \
    exec node dist/main.js
) >"$API_LOG" 2>&1 &
api_pid=$!
(cd apps/web && PORT="$WEB_PORT" exec node node_modules/next/dist/bin/next start \
  --hostname 127.0.0.1 --port "$WEB_PORT") >"$WEB_LOG" 2>&1 &
web_pid=$!

cleanup() {
  kill "$api_pid" "$web_pid" 2>/dev/null || true
  wait "$api_pid" "$web_pid" 2>/dev/null || true
}
trap cleanup EXIT

wait_for_http() {
  local url="$1"
  local pid="$2"
  local log="$3"
  local destination="$4"

  for attempt in $(seq 1 45); do
    if curl --fail --silent "$url" >"$destination"; then
      return 0
    fi
    if ! kill -0 "$pid" 2>/dev/null; then
      cat "$log"
      return 1
    fi
    sleep 1
  done

  cat "$log"
  echo "Timed out waiting for $url" >&2
  return 1
}

wait_for_http "http://127.0.0.1:$API_PORT/health" "$api_pid" "$API_LOG" "$API_RESPONSE"
node --input-type=module - "$API_RESPONSE" <<'NODE'
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const response = JSON.parse(readFileSync(process.argv[2], "utf8"));
assert.deepEqual(response, { status: "ok" });
NODE

wait_for_http "http://127.0.0.1:$WEB_PORT" "$web_pid" "$WEB_LOG" "$WEB_RESPONSE"
grep -Fq "Feature Flags Platform" "$WEB_RESPONSE"

if [[ "${AUTH_FLOW_INTEGRATION:-false}" == "true" ]]; then
  node apps/web/tooling/auth-flow.integration.mjs
fi

echo "API auth environment validation, API /health, and web homepage smoke checks passed."
