#!/usr/bin/env bash
set -euo pipefail

API_PORT=4318
WEB_PORT=4317
API_LOG=/tmp/feature-flags-api-smoke.log
WEB_LOG=/tmp/feature-flags-web-smoke.log
API_RESPONSE=/tmp/feature-flags-api-health.json
WEB_RESPONSE=/tmp/feature-flags-web-home.html
API_AUTH_JWKS_URL="${AUTH_JWKS_URL:-http://127.0.0.1:3000/api/auth/jwks}"
API_AUTH_JWT_ISSUER="${AUTH_JWT_ISSUER:-http://127.0.0.1:3000}"
OPERATIONS_OPERATOR_TEST_EMAIL="${OPERATIONS_OPERATOR_TEST_EMAIL:-qa-operations-operator@example.test}"
OPERATIONS_OPERATOR_TEST_PASSWORD="${OPERATIONS_OPERATOR_TEST_PASSWORD:-Operations-E2E-Password-123!}"

if [[ "${MULTI_BROWSER_INVITATION_RESEND_E2E:-false}" == "true" ]]; then
  if [[ "${QA_023_DISPOSABLE_DATABASE_ACK:-}" != "true" ]]; then
    echo "QA-023 invitation browser smoke requires QA_023_DISPOSABLE_DATABASE_ACK=true." >&2
    exit 1
  fi
  if [[ "${QA_024_DISPOSABLE_DATABASE_ACK:-}" != "true" ]]; then
    echo "QA-024 cancellation browser smoke requires QA_024_DISPOSABLE_DATABASE_ACK=true." >&2
    exit 1
  fi
fi

node --input-type=module <<'NODE'
import assert from "node:assert/strict";

const { loadEnvironment } = await import("./apps/api/dist/config/environment.js");
const authEnvironment = {
  DATABASE_URL:
    process.env.DATABASE_URL ??
    "postgresql://feature_flags:smoke-only@127.0.0.1:5432/feature_flags",
  AUTH_JWKS_URL: process.env.AUTH_JWKS_URL ?? "http://127.0.0.1:3000/api/auth/jwks",
  AUTH_JWT_ISSUER: process.env.AUTH_JWT_ISSUER ?? "http://127.0.0.1:3000",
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
    AUTH_JWKS_URL="$API_AUTH_JWKS_URL" \
    AUTH_JWT_ISSUER="$API_AUTH_JWT_ISSUER" \
    AUTH_JWT_AUDIENCE="feature-flags-api" \
    exec node dist/main.js
) >"$API_LOG" 2>&1 &
api_pid=$!
if [[ "${APPROVAL_BROWSER_E2E:-false}" == "true" ]]; then
  # Use the supported wrapper so loopback stub gating and the actual bind host
  # are derived from the same validated BETTER_AUTH_URL.
  (cd apps/web && NODE_ENV=development NEXT_TELEMETRY_DISABLED=1 PORT="$WEB_PORT" \
    exec node tooling/start-web.mjs dev) >"$WEB_LOG" 2>&1 &
else
  (cd apps/web && PORT="$WEB_PORT" exec node tooling/start-web.mjs start) >"$WEB_LOG" 2>&1 &
fi
web_pid=$!

finish() {
  local exit_status=$?
  trap - EXIT

  if (( exit_status != 0 )); then
    printf '\n=== Web application diagnostics (last 160 lines) ===\n' >&2
    tail -n 160 "$WEB_LOG" >&2 || true
    printf '\n=== API application diagnostics (last 160 lines) ===\n' >&2
    tail -n 160 "$API_LOG" >&2 || true
  fi

  kill "$api_pid" "$web_pid" 2>/dev/null || true
  wait "$api_pid" "$web_pid" 2>/dev/null || true
  exit "$exit_status"
}
trap finish EXIT

wait_for_http() {
  local url="$1"
  local pid="$2"
  local log="$3"
  local destination="$4"

  local attempts=45
  if [[ "$url" == *":$WEB_PORT" ]] && [[ "${APPROVAL_BROWSER_E2E:-false}" == "true" ]]; then
    attempts=120
  fi

  for attempt in $(seq 1 "$attempts"); do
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

if [[ "${APPROVAL_BROWSER_E2E:-false}" == "true" ]]; then
  node apps/web/tooling/approval-dashboard.browser-e2e.mjs
fi

if [[ "${MULTI_BROWSER_E2E:-false}" == "true" ]]; then
  npx --yes --package=playwright@1.65.2 -c 'PLAYWRIGHT_CLI="$(command -v playwright)" node apps/web/tooling/multi-browser-auth-smoke.mjs'
fi

if [[ "${MULTI_BROWSER_APPROVAL_POLICY_E2E:-false}" == "true" ]]; then
  npx --yes --package=playwright@1.65.2 -c 'PLAYWRIGHT_CLI="$(command -v playwright)" node apps/web/tooling/multi-browser-approval-policy-smoke.mjs'
fi

if [[ "${MULTI_BROWSER_APPROVAL_LIFECYCLE_E2E:-false}" == "true" ]]; then
  npx --yes --package=playwright@1.65.2 -c 'PLAYWRIGHT_CLI="$(command -v playwright)" node apps/web/tooling/multi-browser-approval-lifecycle-smoke.mjs'
fi

if [[ "${MULTI_BROWSER_APPROVAL_QUORUM_E2E:-false}" == "true" ]]; then
  npx --yes --package=playwright@1.65.2 -c 'PLAYWRIGHT_CLI="$(command -v playwright)" node apps/web/tooling/multi-browser-approval-quorum-smoke.mjs'
fi

if [[ "${MULTI_BROWSER_PROJECT_FLAG_E2E:-false}" == "true" ]]; then
  npx --yes --package=playwright@1.65.2 -c 'PLAYWRIGHT_CLI="$(command -v playwright)" node apps/web/tooling/multi-browser-project-flag-lifecycle-smoke.mjs'
fi

if [[ "${MULTI_BROWSER_INVITATION_RESEND_E2E:-false}" == "true" ]]; then
  npx --yes --package=playwright@1.65.2 -c 'PLAYWRIGHT_CLI="$(command -v playwright)" node apps/web/tooling/multi-browser-invitation-resend-smoke.mjs'
fi

if [[ "${MULTI_BROWSER_APPROVAL_DELEGATION_E2E:-false}" == "true" ]]; then
  npx --yes --package=playwright@1.65.2 -c 'PLAYWRIGHT_CLI="$(command -v playwright)" node apps/web/tooling/multi-browser-approval-delegation-lifecycle-smoke.mjs'
fi

if [[ "${MULTI_BROWSER_OPERATIONS_OPERATOR_E2E:-false}" == "true" ]]; then
  source tooling/operations-operator-smoke-setup.sh
  setup_operations_operator_smoke
fi

echo "API auth environment validation, API /health, web homepage smoke, and configured browser checks passed."
