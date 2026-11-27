import { timingSafeEqual } from "node:crypto";
import { FastifyAdapter } from "@nestjs/platform-fastify";
import type { ApiLogLevel } from "../config/environment.js";
import type { ApiHttpMetrics } from "../observability/http-metrics.js";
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

  const match = /^Bearer ([A-Za-z0-9._~-]{32,256})$/.exec(authorization);
  if (!match) return false;

  const token = match[1];
  if (!token) return false;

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
    instance.get("/metrics", (request, reply) => {
      if (!hasMetricsBearerToken(request.headers.authorization, metricsToken)) {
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
