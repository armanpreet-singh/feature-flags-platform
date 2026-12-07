const MAX_OPERATOR_IDS = 50;
const MAX_METRICS_BYTES = 512 * 1024;
const MAX_METRICS_LINES = 20_000;

function isValidOperatorId(value) {
  return typeof value === "string" &&
    value.length >= 1 &&
    value.length <= 256 &&
    !/[\s,\u0000-\u001f\u007f]/u.test(value);
}

/**
 * Parse a comma-separated operator allowlist. Any malformed entry fails closed
 * for the complete value rather than silently granting a partial allowlist.
 */
export function parsePlatformOperatorUserIds(value) {
  if (typeof value !== "string" || value.trim() === "") return [];
  const rawEntries = value.split(",");
  if (rawEntries.some((entry) => /[\u0000-\u001f\u007f]/u.test(entry))) return [];
  const entries = rawEntries.map((entry) => entry.trim());
  if (entries.length > MAX_OPERATOR_IDS || entries.some((entry) => !isValidOperatorId(entry))) {
    return [];
  }
  return [...new Set(entries)];
}

export function isPlatformOperator(userId, configuredUserIds) {
  if (!isValidOperatorId(userId)) return false;
  return parsePlatformOperatorUserIds(configuredUserIds).includes(userId);
}

function parseLabels(source) {
  const labels = {};
  let index = 0;
  while (index < source.length) {
    while (source[index] === " " || source[index] === ",") index += 1;
    if (index >= source.length) break;

    const keyMatch = /^[a-zA-Z_][a-zA-Z0-9_]*/u.exec(source.slice(index));
    if (!keyMatch) return null;
    const key = keyMatch[0];
    index += key.length;
    if (source[index] !== "=" || source[index + 1] !== '"') return null;
    index += 2;

    let value = "";
    let closed = false;
    while (index < source.length) {
      const character = source[index];
      if (character === '"') {
        closed = true;
        index += 1;
        break;
      }
      if (character === "\\") {
        index += 1;
        const escaped = source[index];
        if (escaped === "n") value += "\n";
        else if (escaped === '"' || escaped === "\\") value += escaped;
        else return null;
        index += 1;
        continue;
      }
      if (character === "\n" || character === "\r") return null;
      value += character;
      index += 1;
    }

    if (!closed || Object.hasOwn(labels, key)) return null;
    labels[key] = value;
    while (source[index] === " ") index += 1;
    if (index < source.length && source[index] !== ",") return null;
  }
  return labels;
}

function parseMetricLine(line) {
  const match = /^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{([^}]*)\})?\s+([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[+-]Inf|NaN)(?:\s+\d+)?\s*$/u.exec(line);
  if (!match) return null;
  const value = Number(match[3]);
  if (!Number.isFinite(value) || value < 0) return null;
  const labels = match[2] === undefined ? {} : parseLabels(match[2]);
  if (labels === null) return null;
  return { name: match[1], labels, value };
}

/**
 * Aggregate only the bounded metric families used by the operations UI.
 * Raw labels, routes and exposition text are never returned to the caller.
 */
export function parsePrometheusMetrics(exposition) {
  if (typeof exposition !== "string" || exposition.length > MAX_METRICS_BYTES) return null;
  const lines = exposition.split(/\r?\n/u);
  if (lines.length > MAX_METRICS_LINES) return null;

  let requestCount = 0;
  let serverErrorCount = 0;
  let activeRequests = null;
  const histogramBuckets = new Map();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#")) continue;
    const sample = parseMetricLine(line);
    if (!sample) continue;

    if (sample.name === "http_server_requests_total") {
      requestCount += sample.value;
      if (/^5[0-9]{2}$/u.test(sample.labels.http_response_status_code ?? "")) {
        serverErrorCount += sample.value;
      }
    } else if (sample.name === "http_server_request_duration_seconds_bucket") {
      const upper = sample.labels.le;
      if (upper === "+Inf") {
        histogramBuckets.set("+Inf", (histogramBuckets.get("+Inf") ?? 0) + sample.value);
      } else if (upper !== undefined) {
        const parsedUpper = Number(upper);
        if (Number.isFinite(parsedUpper) && parsedUpper >= 0) {
          const key = String(parsedUpper);
          histogramBuckets.set(key, (histogramBuckets.get(key) ?? 0) + sample.value);
        }
      }
    } else if (sample.name === "http_server_active_requests") {
      activeRequests = sample.value;
    }
  }

  const sortedBuckets = [...histogramBuckets.entries()].sort((left, right) => {
    if (left[0] === "+Inf") return 1;
    if (right[0] === "+Inf") return -1;
    return Number(left[0]) - Number(right[0]);
  });
  let estimatedP95UpperBoundSeconds = null;
  let p95AboveHighestBucket = false;
  if (requestCount > 0 && sortedBuckets.length > 0) {
    const target = Math.ceil(requestCount * 0.95);
    const selected = sortedBuckets.find(([, count]) => count >= target);
    if (selected?.[0] === "+Inf") p95AboveHighestBucket = true;
    else if (selected) estimatedP95UpperBoundSeconds = Number(selected[0]);
  }

  return {
    requestCount,
    serverErrorCount,
    serverErrorRatePercent: requestCount > 0 ? (serverErrorCount / requestCount) * 100 : null,
    estimatedP95UpperBoundSeconds,
    p95AboveHighestBucket,
    activeRequests,
  };
}

const API_METRICS_TOKEN_PATTERN = /^[A-Za-z0-9._~-]{32,256}$/u;
const REQUEST_TIMEOUT_MS = 3_000;

async function readBoundedMetricsExposition(response) {
  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_METRICS_BYTES) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }
  if (!response.body) return "";

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const chunks = [];
  let bytesRead = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytesRead += value.byteLength;
      if (bytesRead > MAX_METRICS_BYTES) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return chunks.join("");
  } finally {
    reader.releaseLock();
  }
}

/**
 * Read the bounded operations snapshot using injectable transport and runtime
 * inputs. The Next.js server-only facade supplies process.env and global fetch;
 * unit tests supply deterministic fixtures and never contact a real service.
 */
export async function loadOperationsSnapshotData({
  environment,
  fetchImpl = fetch,
  now = () => new Date(),
  performanceNow = () => performance.now(),
}) {
  const observedAt = now().toISOString();
  const configured = environment.FEATURE_FLAGS_API_URL;
  let origin = null;
  if (configured) {
    try {
      const url = new URL(configured);
      const validProtocol = url.protocol === "http:" || url.protocol === "https:";
      const validPath = url.pathname === "/" || url.pathname === "";
      const productionTransportIsSecure =
        environment.NODE_ENV !== "production" || url.protocol === "https:";
      if (
        validProtocol &&
        url.hostname &&
        !url.username &&
        !url.password &&
        validPath &&
        !url.search &&
        !url.hash &&
        productionTransportIsSecure
      ) {
        origin = url.origin;
      }
    } catch {
      origin = null;
    }
  }

  if (!origin) {
    const unconfigured = {
      status: "not-configured",
      httpStatus: null,
      latencyMs: null,
    };
    return {
      observedAt,
      liveness: unconfigured,
      readiness: unconfigured,
      metrics: { status: "not-configured", values: null },
    };
  }

  async function checkHealth(path) {
    const startedAt = performanceNow();
    try {
      const response = await fetchImpl(new URL(path, origin), {
        method: "GET",
        headers: { accept: "application/json" },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const latencyMs = Math.round(performanceNow() - startedAt);
      const body = await response.json().catch(() => null);
      const healthy =
        response.ok &&
        typeof body === "object" &&
        body !== null &&
        "status" in body &&
        body.status === "ok";
      return {
        status: healthy ? "healthy" : "unavailable",
        httpStatus: response.status,
        latencyMs,
      };
    } catch {
      return { status: "unavailable", httpStatus: null, latencyMs: null };
    }
  }

  async function loadMetrics() {
    const token = environment.OPS_DASHBOARD_API_METRICS_TOKEN;
    if (!token || !API_METRICS_TOKEN_PATTERN.test(token)) {
      return { status: "not-configured", values: null };
    }
    try {
      const response = await fetchImpl(new URL("/metrics", origin), {
        method: "GET",
        headers: {
          accept: "text/plain",
          authorization: `Bearer ${token}`,
        },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.status === 404) return { status: "disabled", values: null };
      if (response.status === 401 || response.status === 403) {
        return { status: "unauthorized", values: null };
      }
      if (response.status === 429) return { status: "rate-limited", values: null };
      if (!response.ok) return { status: "unavailable", values: null };

      const exposition = await readBoundedMetricsExposition(response);
      if (exposition === null) return { status: "invalid-response", values: null };
      const values = parsePrometheusMetrics(exposition);
      return values
        ? { status: "available", values }
        : { status: "invalid-response", values: null };
    } catch {
      return { status: "unavailable", values: null };
    }
  }

  const [liveness, readiness, metrics] = await Promise.all([
    checkHealth("/health"),
    checkHealth("/health/ready"),
    loadMetrics(),
  ]);
  return { observedAt, liveness, readiness, metrics };
}
