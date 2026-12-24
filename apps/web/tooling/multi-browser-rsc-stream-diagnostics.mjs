const REQUEST_CORRELATION_WINDOW_MS = 5_000;
const DOCUMENT_RECOVERY_WINDOW_MS = 30_000;

/**
 * Classifies one browser RSC stream exception using the nearest failed,
 * same-origin RSC request and the next successful full-document navigation.
 *
 * A same-route document response is a Next.js fallback. A different supported
 * app-route document response means the failed stream was superseded by the
 * next explicit browser navigation; that is safe only because the smoke then
 * continues to assert the target route's application state.
 *
 * @param {{
 *   failure: { at: number },
 *   failedRscRequests: Array<{ pathname: string, failedAt: number }>,
 *   successfulDocumentResponses: Array<{ pathname: string, at: number }>
 * }} input
 * @returns {{
 *   kind: "same-route-fallback" | "superseded-navigation" | "unrecovered";
 *   requestPath?: string;
 *   navigationPath?: string;
 *   reason?: string;
 *   correlationDeltaMs?: number;
 * }}
 */
export function classifyRscStreamFailure({
  failure,
  failedRscRequests,
  successfulDocumentResponses,
}) {
  const correlatedRequest = failedRscRequests
    .map((request) => ({
      request,
      delta: Math.abs(request.failedAt - failure.at),
    }))
    .filter(({ delta }) => delta <= REQUEST_CORRELATION_WINDOW_MS)
    .sort((left, right) => left.delta - right.delta)[0];

  if (!correlatedRequest) {
    return {
      kind: "unrecovered",
      reason: "no failed same-origin RSC request within " + REQUEST_CORRELATION_WINDOW_MS + "ms",
    };
  }

  const { request, delta } = correlatedRequest;
  const laterDocumentResponses = successfulDocumentResponses
    .filter((response) =>
      response.at >= request.failedAt &&
      response.at - request.failedAt <= DOCUMENT_RECOVERY_WINDOW_MS
    )
    .sort((left, right) => left.at - right.at);

  const sameRouteFallback = laterDocumentResponses.find(
    (response) => response.pathname === request.pathname,
  );
  if (sameRouteFallback) {
    return {
      kind: "same-route-fallback",
      requestPath: request.pathname,
      navigationPath: sameRouteFallback.pathname,
      correlationDeltaMs: delta,
    };
  }

  const supersedingNavigation = laterDocumentResponses.find(
    (response) => response.pathname !== request.pathname,
  );
  if (supersedingNavigation) {
    return {
      kind: "superseded-navigation",
      requestPath: request.pathname,
      navigationPath: supersedingNavigation.pathname,
      correlationDeltaMs: delta,
    };
  }

  return {
    kind: "unrecovered",
    requestPath: request.pathname,
    correlationDeltaMs: delta,
    reason: "no successful document navigation followed the failed RSC request",
  };
}
