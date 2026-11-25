/**
 * Bound JSON request parsing before guards and controllers are invoked.
 * Current evaluation-context and 100-event analytics contracts fit within
 * this ceiling; no route depends on an unbounded JSON body parser.
 */
export const API_HTTP_BODY_LIMIT_BYTES = 256 * 1024;
