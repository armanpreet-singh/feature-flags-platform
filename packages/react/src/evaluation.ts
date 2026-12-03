import type { FeatureFlagsRefreshSubscription } from "./index.js";

/** Build a stable identity for one flag/context/default/refresh generation. */
export function createFeatureFlagRequestKey(
  flagKey: string,
  contextFingerprint: string,
  defaultValue: boolean,
  refreshRevision: number,
): string {
  return JSON.stringify([flagKey, contextFingerprint, defaultValue, refreshRevision]);
}

/**
 * Run one effect-owned evaluation. The returned cleanup fences late results
 * after dependency changes or unmount, while keeping invalid results and
 * rejections on the error path.
 */
export function startFeatureFlagEvaluation<TRequest>(
  evaluate: (request: TRequest) => Promise<unknown>,
  request: TRequest,
  onSuccess: (value: boolean) => void,
  onError: (error: Error) => void,
): () => void {
  let active = true;

  void Promise.resolve()
    .then(() => evaluate(request))
    .then((value) => {
      if (!active) return;
      if (typeof value !== "boolean") {
        throw new TypeError("Feature flag evaluator must resolve to a Boolean.");
      }
      onSuccess(value);
    })
    .catch((error: unknown) => {
      if (!active) return;
      onError(
        error instanceof Error
          ? error
          : new Error("Feature flag evaluation failed."),
      );
    });

  return () => {
    active = false;
  };
}

/** Own a browser-safe refresh subscription for exactly one provider effect. */
export function startFeatureFlagRefreshSubscription(
  subscribeToRefresh: ((onRefresh: () => void) => FeatureFlagsRefreshSubscription) | undefined,
  onRefresh: () => void,
  onError: (error: Error) => void,
): () => void {
  if (!subscribeToRefresh) return () => undefined;

  let subscription: FeatureFlagsRefreshSubscription | undefined;
  try {
    subscription = subscribeToRefresh(onRefresh);
  } catch (error) {
    try {
      onError(
        error instanceof Error
          ? error
          : new Error("Feature flag refresh subscription failed."),
      );
    } catch {
      // Keep application error handlers isolated from the provider lifecycle.
    }
  }

  return () => subscription?.close();
}
