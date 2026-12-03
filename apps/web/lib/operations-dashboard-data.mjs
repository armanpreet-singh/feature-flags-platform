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
