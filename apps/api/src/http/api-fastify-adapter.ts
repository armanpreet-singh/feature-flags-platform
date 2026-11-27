import { timingSafeEqual } from "node:crypto";
import { FastifyAdapter } from "@nestjs/platform-fastify";
import type { ApiLogLevel } from "../config/environment.js";
import type { ApiHttpMetrics } from "../observability/http-metrics.js";
import {
  API_METRICS_SCRAPE_RATE_LIMIT_MAX_REQUESTS,
  API_METRICS_SCRAPE_RATE_LIMIT_SCOPE,
  API_METRICS_SCRAPE_RATE_LIMIT_WINDOW_MS,
  API_METRICS_TOKEN_PATTERN,
  API_METRICS_UNAUTHORIZED_WARNING_THRESHOLD,
} from "../observability/metrics-config.js";
import { EvaluationRateLimiter } from "../evaluation/evaluation-rate-limiter.js";
import { API_HTTP_BODY_LIMIT_BYTES } from "./api-http-options.js";
import {
  createRequestId,
  REQUEST_ID_HEADER,
} from "./request-correlation.js";

function hasMetricsBearerToken(
  authorization: string | string[] | undefined,
  expectedToken: string,
): boolean {
  if (typeof authorization !== "string") return false;

  const match = /^Bearer (.+)$/.exec(authorization);
  if (!match) return false;

  const token = match[1];
  if (!token || !API_METRICS_TOKEN_PATTERN.test(token)) return false;

  const supplied = Buffer.from(token, "utf8");
  const expected = Buffer.from(expectedToken, "utf8");

  return (
    supplied.length === expected.length &&
    timingSafeEqual(supplied, expected)
  );
}

/**
 * Centralize HTTP logging, request-ID behavior and metrics so application
 * startup and the observability integration suites exercise the same adapter.
 * Pino serializers deliberately omit headers, query strings, bodies, response
 * headers and error messages/stacks.
 */
export function createApiFastifyAdapter(
  logLevel: ApiLogLevel,
  metrics?: ApiHttpMetrics,
  metricsToken?: string,
): FastifyAdapter {
  const adapter = new FastifyAdapter({
    bodyLimit: API_HTTP_BODY_LIMIT_BYTES,
    requestIdHeader: false,
    genReqId: createRequestId,
    logger: {
      level: logLevel,
      serializers: {
        req: (request: { method?: string; url?: string }) => ({
          method: request.method ?? "UNKNOWN",
          url: request.url?.split("?", 1)[0] ?? "/",
        }),
        res: (response: { statusCode: number }) => ({
          statusCode: response.statusCode,
        }),
        err: (error: Error) => ({
          type: error.name,
          message: "Request failed",
          stack: "",
        }),
      },
    },
  });

  const instance = adapter.getInstance();
  const requestStartedAt = new WeakMap<object, number>();

  instance.addHook("onRequest", (request, reply, done) => {
    reply.header(REQUEST_ID_HEADER, request.id);

    // Do not count scrapes (successful or rejected) as application requests.
    if (metrics && request.routeOptions.url !== "/metrics") {
      requestStartedAt.set(request, metrics.beginRequest());

      // Fastify's onResponse hook is not guaranteed when a client aborts.
      // Delete before decrementing so close/onResponse cannot account for the
      // same in-flight request twice.
      reply.raw.once("close", () => {
        if (requestStartedAt.has(request)) {
          requestStartedAt.delete(request);
          metrics.cancelRequest();
        }
      });
    }

    done();
  });

  if (metrics) {
    instance.addHook("onResponse", (request, reply, done) => {
      const startedAt = requestStartedAt.get(request);
      if (startedAt !== undefined) {
        requestStartedAt.delete(request);
        metrics.finishRequest(
          startedAt,
          request.method,
          request.routeOptions.url,
          reply.statusCode,
        );
      }
      done();
    });
  }

  if (metrics && metricsToken) {
    const scrapeRateLimiter = new EvaluationRateLimiter();
    let unauthorizedWindowStartedAt = 0;
    let unauthorizedScrapeCount = 0;
    let unauthorizedWarningEmitted = false;

    instance.get("/metrics", (request, reply) => {
      const rateLimit = scrapeRateLimiter.consumeScoped(
        API_METRICS_SCRAPE_RATE_LIMIT_SCOPE,
        request.ip,
        API_METRICS_SCRAPE_RATE_LIMIT_MAX_REQUESTS,
        API_METRICS_SCRAPE_RATE_LIMIT_WINDOW_MS,
      );
      if (!rateLimit.allowed) {
        return reply
          .code(429)
          .header("retry-after", String(rateLimit.retryAfterSeconds))
          .send({
            statusCode: 429,
            error: "Too Many Requests",
            message: "Metrics scrape rate limit exceeded.",
          });
      }

      if (!hasMetricsBearerToken(request.headers.authorization, metricsToken)) {
        const now = Date.now();
        if (
          now < unauthorizedWindowStartedAt ||
          now - unauthorizedWindowStartedAt >= API_METRICS_SCRAPE_RATE_LIMIT_WINDOW_MS
        ) {
          unauthorizedWindowStartedAt = now;
          unauthorizedScrapeCount = 0;
          unauthorizedWarningEmitted = false;
        }

        unauthorizedScrapeCount += 1;
        if (
          unauthorizedScrapeCount >= API_METRICS_UNAUTHORIZED_WARNING_THRESHOLD &&
          !unauthorizedWarningEmitted
        ) {
          unauthorizedWarningEmitted = true;
          instance.log.warn(
            { event: "api.metrics.unauthorized_scrape" },
            "Repeated unauthorized metrics scrapes rejected",
          );
        }

        return reply
          .code(401)
          .header("www-authenticate", "Bearer")
          .send({
            statusCode: 401,
            error: "Unauthorized",
            message: "Unauthorized",
          });
      }

      return reply
        .header("cache-control", "no-store")
        .type("text/plain; version=0.0.4; charset=utf-8")
        .send(metrics.renderPrometheus());
    });
  }

  return adapter;
}
