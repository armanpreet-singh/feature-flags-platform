#!/usr/bin/env bash
# Helpers for positive-path operator and configured-metrics browser smokes.
# Expects smoke-apps.sh to define web_pid, WEB_PORT, WEB_LOG, WEB_RESPONSE,
# OPERATIONS_OPERATOR_TEST_EMAIL, OPERATIONS_OPERATOR_TEST_PASSWORD and
# wait_for_http() before calling setup_operations_operator_smoke().

wait_for_web_port_release() {
  local port="$1"
  node --input-type=module - "$port" <<'NODE'
import { createServer } from "node:net";
const port = Number(process.argv[2]);

async function canBind() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", (error) => {
      if (error.code === "EADDRINUSE") resolve(false);
      else reject(error);
    });
    server.listen(port, "127.0.0.1", () => {
      server.close((error) => error ? reject(error) : resolve(true));
    });
  });
}

for (let attempt = 0; attempt < 50; attempt += 1) {
  if (await canBind()) process.exit(0);
  await new Promise((resolve) => setTimeout(resolve, 100));
}
process.exit(1);
NODE
}

stop_operations_web_server() {
  kill -TERM "$web_pid" 2>/dev/null || true
  for _attempt in {1..30}; do
    if ! kill -0 "$web_pid" 2>/dev/null; then break; fi
    sleep 0.1
  done
  if kill -0 "$web_pid" 2>/dev/null; then
    kill -KILL "$web_pid" 2>/dev/null || true
  fi
  wait "$web_pid" 2>/dev/null || true

  if ! wait_for_web_port_release "$WEB_PORT"; then
    echo "Timed out waiting for the old Next.js process to release port $WEB_PORT" >&2
    return 1
  fi
}

start_operations_web_server() {
  local operator_id="$1"
  local metrics_mode="$2"

  if [[ "$metrics_mode" == "configured" ]]; then
    (
      cd apps/web
      env -u API_METRICS_TOKEN \
        NODE_ENV=development \
        NEXT_TELEMETRY_DISABLED=1 \
        PLATFORM_OPERATOR_USER_IDS="$operator_id" \
        OPS_DASHBOARD_API_METRICS_TOKEN="$OPS_DASHBOARD_API_METRICS_TOKEN" \
        node node_modules/next/dist/bin/next dev \
        --hostname 127.0.0.1 --port "$WEB_PORT"
    ) >"$WEB_LOG" 2>&1 &
  else
    (
      cd apps/web
      env -u API_METRICS_TOKEN -u OPS_DASHBOARD_API_METRICS_TOKEN \
        NODE_ENV=development \
        NEXT_TELEMETRY_DISABLED=1 \
        PLATFORM_OPERATOR_USER_IDS="$operator_id" \
        node node_modules/next/dist/bin/next dev \
        --hostname 127.0.0.1 --port "$WEB_PORT"
    ) >"$WEB_LOG" 2>&1 &
  fi

  web_pid=$!
  wait_for_http "http://127.0.0.1:$WEB_PORT" "$web_pid" "$WEB_LOG" "$WEB_RESPONSE"
}

setup_operations_operator_smoke() {
  local operator_id
  operator_id="$(
    AUTH_TEST_BASE_URL="http://127.0.0.1:$WEB_PORT" \
    OPERATIONS_OPERATOR_TEST_EMAIL="$OPERATIONS_OPERATOR_TEST_EMAIL" \
    OPERATIONS_OPERATOR_TEST_PASSWORD="$OPERATIONS_OPERATOR_TEST_PASSWORD" \
    node apps/web/tooling/operations-operator-fixture.mjs
  )"
  if [[ -z "$operator_id" ]]; then
    echo "The operations operator fixture did not return a user ID" >&2
    return 1
  fi

  # Preserve QA-021's unconfigured-metrics assertion before adding the web-side
  # scrape credential. The API endpoint may be enabled only in disposable CI.
  stop_operations_web_server
  start_operations_web_server "$operator_id" "not-configured"

  AUTH_TEST_BASE_URL="http://127.0.0.1:$WEB_PORT" \
  OPERATIONS_OPERATOR_TEST_EMAIL="$OPERATIONS_OPERATOR_TEST_EMAIL" \
  OPERATIONS_OPERATOR_TEST_PASSWORD="$OPERATIONS_OPERATOR_TEST_PASSWORD" \
    npx --yes --package=playwright@1.65.2 -c 'PLAYWRIGHT_CLI="$(command -v playwright)" node apps/web/tooling/multi-browser-operations-operator-smoke.mjs'

  if [[ "${MULTI_BROWSER_OPERATIONS_METRICS_E2E:-false}" == "true" ]]; then
    local api_metrics_token="${API_METRICS_TOKEN:-}"
    local web_metrics_token="${OPS_DASHBOARD_API_METRICS_TOKEN:-}"
    if [[ "${API_METRICS_ENABLED:-false}" != "true" ||
      -z "$api_metrics_token" ||
      "$api_metrics_token" != "$web_metrics_token" ]]; then
      echo "Configured operations metrics smoke requires matching CI-only API and web metrics tokens" >&2
      return 1
    fi
    node --input-type=module - "$api_metrics_token" <<'NODE'
import assert from "node:assert/strict";
assert.match(process.argv[2] ?? "", /^[A-Za-z0-9._~-]{32,256}$/u);
NODE

    # Only the restarted Next.js process receives the server-side scrape token.
    stop_operations_web_server
    start_operations_web_server "$operator_id" "configured"

    AUTH_TEST_BASE_URL="http://127.0.0.1:$WEB_PORT" \
    OPERATIONS_OPERATOR_TEST_EMAIL="$OPERATIONS_OPERATOR_TEST_EMAIL" \
    OPERATIONS_OPERATOR_TEST_PASSWORD="$OPERATIONS_OPERATOR_TEST_PASSWORD" \
      npx --yes --package=playwright@1.65.2 -c 'PLAYWRIGHT_CLI="$(command -v playwright)" node apps/web/tooling/multi-browser-operations-metrics-smoke.mjs'
  fi
}
