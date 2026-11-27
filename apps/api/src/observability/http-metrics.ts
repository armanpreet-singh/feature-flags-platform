import { performance } from "node:perf_hooks";

const HISTOGRAM_BUCKETS_SECONDS = [
  0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5,
] as const;

const KNOWN_METHODS = new Set([
  "GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS",
]);
const MAX_REQUEST_SERIES = 250;

interface RequestSeries {
  method: string;
  route: string;
  statusCode: string;
  count: number;
  durationSecondsSum: number;
  bucketCounts: number[];
}

function normalizeMethod(method: string): string {
  const normalized = method.toUpperCase();
  return KNOWN_METHODS.has(normalized) ? normalized : "OTHER";
}

/**
 * Fastify supplies the registered route template (for example,
 * /projects/:projectId), never the raw request URL or query string.
 */
function normalizeRoute(route: string | undefined): string {
  if (
    !route ||
    !route.startsWith("/") ||
    route.length > 160 ||
    route.includes("?") ||
    route.includes("#")
  ) {
    return "__unmatched__";
  }

  return route;
}

function normalizeStatusCode(statusCode: number): string {
  return Number.isInteger(statusCode) && statusCode >= 100 && statusCode <= 599
    ? String(statusCode)
    : "500";
}

function escapeLabelValue(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("\n", "\\n")
    .replaceAll("\"", "\\\"");
}

/**
 * Small process-local HTTP metrics recorder. It deliberately records only
 * bounded method, registered route-template and status labels. It never reads
 * request headers, query strings, request IDs or tenant/resource identifiers.
 */
export class ApiHttpMetrics {
  private readonly series = new Map<string, RequestSeries>();
  private readonly now: () => number;
  private activeRequests = 0;

  constructor(now: () => number = () => performance.now()) {
    this.now = now;
  }

  beginRequest(): number {
    this.activeRequests += 1;
    return this.now();
  }

  cancelRequest(): void {
    this.activeRequests = Math.max(0, this.activeRequests - 1);
  }

  finishRequest(
    startedAt: number,
    method: string,
    route: string | undefined,
    statusCode: number,
  ): void {
    this.cancelRequest();

    const labels = {
      method: normalizeMethod(method),
      route: normalizeRoute(route),
      statusCode: normalizeStatusCode(statusCode),
    };
    const series = this.getOrCreateSeries(labels);
    const durationSeconds = Math.max(0, this.now() - startedAt) / 1_000;

    series.count += 1;
    series.durationSecondsSum += durationSeconds;

    HISTOGRAM_BUCKETS_SECONDS.forEach((bucket, index) => {
      if (durationSeconds <= bucket) {
        series.bucketCounts[index] = (series.bucketCounts[index] ?? 0) + 1;
      }
    });
  }

  renderPrometheus(): string {
    const lines = [
      "# HELP http_server_requests_total Completed HTTP requests.",
      "# TYPE http_server_requests_total counter",
      "# HELP http_server_request_duration_seconds HTTP server request duration in seconds.",
      "# TYPE http_server_request_duration_seconds histogram",
    ];

    const orderedSeries = [...this.series.values()].sort((left, right) => {
      const leftKey = [left.method, left.route, left.statusCode].join("|");
      const rightKey = [right.method, right.route, right.statusCode].join("|");
      return leftKey.localeCompare(rightKey);
    });

    for (const series of orderedSeries) {
      const labels =
        'http_request_method="' + escapeLabelValue(series.method) + '",' +
        'http_route="' + escapeLabelValue(series.route) + '",' +
        'http_response_status_code="' + series.statusCode + '"';

      lines.push("http_server_requests_total{" + labels + "} " + series.count);

      HISTOGRAM_BUCKETS_SECONDS.forEach((bucket, index) => {
        lines.push(
          "http_server_request_duration_seconds_bucket{" +
            labels +
            ',le="' +
            bucket +
            '"} ' +
            series.bucketCounts[index],
        );
      });

      lines.push(
        "http_server_request_duration_seconds_bucket{" +
          labels +
          ',le="+Inf"} ' +
          series.count,
      );
      lines.push(
        "http_server_request_duration_seconds_sum{" +
          labels +
          "} " +
          Number(series.durationSecondsSum.toFixed(6)),
      );
      lines.push(
        "http_server_request_duration_seconds_count{" +
          labels +
          "} " +
          series.count,
      );
    }

    lines.push(
      "# HELP http_server_active_requests Number of HTTP requests currently being handled.",
    );
    lines.push("# TYPE http_server_active_requests gauge");
    lines.push("http_server_active_requests " + this.activeRequests);

    return lines.join("\n") + "\n";
  }

  private getOrCreateSeries(labels: {
    method: string;
    route: string;
    statusCode: string;
  }): RequestSeries {
    let boundedLabels = labels;
    let key = boundedLabels.method + "\0" + boundedLabels.route + "\0" + boundedLabels.statusCode;
    let series = this.series.get(key);

    // Reserve one slot for the overflow series so total cardinality never
    // exceeds MAX_REQUEST_SERIES.
    if (!series && this.series.size >= MAX_REQUEST_SERIES - 1) {
      boundedLabels = {
        method: "OTHER",
        route: "__other__",
        statusCode: "0",
      };
      key = boundedLabels.method + "\0" + boundedLabels.route + "\0" + boundedLabels.statusCode;
      series = this.series.get(key);
    }

    if (!series) {
      series = {
        ...boundedLabels,
        count: 0,
        durationSecondsSum: 0,
        bucketCounts: HISTOGRAM_BUCKETS_SECONDS.map(() => 0),
      };
      this.series.set(key, series);
    }

    return series;
  }
}
