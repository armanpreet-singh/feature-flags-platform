import { FastifyAdapter } from "@nestjs/platform-fastify";
import type { ApiLogLevel } from "../config/environment.js";
import { API_HTTP_BODY_LIMIT_BYTES } from "./api-http-options.js";
import {
  createRequestId,
  REQUEST_ID_HEADER,
} from "./request-correlation.js";

/**
 * Centralize HTTP logging and request-ID behavior so application startup and
 * the observability integration suite exercise the same Fastify configuration.
 *
 * Fastify/Pino emits JSON to stdout. The serializers deliberately omit request
 * headers, query strings, bodies, response headers and error messages/stacks.
 */
export function createApiFastifyAdapter(
  logLevel: ApiLogLevel,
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

  adapter.getInstance().addHook("onRequest", (request, reply, done) => {
    reply.header(REQUEST_ID_HEADER, request.id);
    done();
  });

  return adapter;
}
