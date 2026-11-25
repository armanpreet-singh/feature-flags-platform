import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";

export const REQUEST_ID_HEADER = "x-request-id";

const REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

/**
 * Accept only bounded printable identifiers. This is diagnostic metadata, not
 * an authentication, authorization, or tenant-scope signal.
 */
export function isValidRequestId(value: string): boolean {
  return REQUEST_ID_PATTERN.test(value);
}

/**
 * Keep a valid upstream correlation ID; replace missing, repeated, or malformed
 * values with a server-generated UUID before Fastify creates the request logger.
 */
export function createRequestId(
  request: Pick<IncomingMessage, "headers">,
): string {
  const candidate = request.headers[REQUEST_ID_HEADER];

  return typeof candidate === "string" && isValidRequestId(candidate)
    ? candidate
    : randomUUID();
}
