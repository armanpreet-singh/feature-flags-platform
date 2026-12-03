export function createFeatureFlagRequestKey(
  flagKey: string, contextFingerprint: string, defaultValue: boolean,
  refreshAllRevision: number, flagRefreshRevision: number,
): string {
  return JSON.stringify([flagKey, contextFingerprint, defaultValue, refreshAllRevision, flagRefreshRevision]);
}
function normalizeError(error: unknown, fallback: string): Error {
  return error instanceof Error ? error : new Error(fallback);
}
export function startFeatureFlagEvaluation<TRequest>(
  evaluate: (request: TRequest) => Promise<unknown>,
  request: TRequest, onSuccess: (value: boolean) => void, onError: (error: Error) => void,
): () => void {
  let active = true;
  void Promise.resolve()
    .then(() => evaluate(request))
    .then((value) => {
      if (!active) return;
      if (typeof value !== "boolean") throw new TypeError("Feature flag evaluator must resolve to a Boolean.");
      onSuccess(value);
    })
    .catch((error: unknown) => {
      if (!active) return;
      try { onError(normalizeError(error, "Feature flag evaluation failed.")); } catch {
        // Consumer callbacks cannot create unhandled rejections.
      }
    })
    .catch(() => undefined);
  return () => { active = false; };
}

/** Own and coalesce a browser-safe refresh subscription for one provider effect. */
export function startFeatureFlagRefreshSubscription(
  subscribeToRefresh: ((onRefresh: () => void) => { close(): void }) | undefined,
  onRefresh: () => void, onError: (error: Error) => void,
): () => void {
  if (!subscribeToRefresh) return () => undefined;
  let subscription: { close(): void } | undefined;
  let active = true;
  let refreshQueued = false;
  const report = (error: unknown, fallback: string) => {
    try { onError(normalizeError(error, fallback)); } catch {
      // Application callbacks must not break provider setup or cleanup.
    }
  };
  const scheduleRefresh = () => {
    if (!active || refreshQueued) return;
    refreshQueued = true;
    void Promise.resolve().then(() => {
      refreshQueued = false;
      if (!active) return;
      try { onRefresh(); } catch (error) {
        report(error, "Feature flag refresh notification failed.");
      }
    }).catch(() => undefined);
  };
  try { subscription = subscribeToRefresh(scheduleRefresh); } catch (error) {
    report(error, "Feature flag refresh subscription failed.");
  }
  return () => {
    active = false;
    try { subscription?.close(); } catch (error) {
      report(error, "Feature flag refresh subscription cleanup failed.");
    }
  };
}
