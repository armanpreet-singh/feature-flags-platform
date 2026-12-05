"use client";
import {
  createContext, createElement, useCallback, useContext, useEffect, useMemo,
  useRef, useState, type ReactNode,
} from "react";
import type { FeatureFlagsContext } from "@feature-flags/contracts/sdk";
import { createFeatureFlagRequestKey, startFeatureFlagEvaluation, startFeatureFlagRefreshSubscription } from "./evaluation.js";

/** Browser targeting attributes only; authenticated identity is server-derived. */
export type FeatureFlagEvaluationContext = Omit<FeatureFlagsContext, "userId">;
export interface FeatureFlagEvaluationRequest {
  readonly flagKey: string;
  readonly context: FeatureFlagEvaluationContext;
  readonly defaultValue: boolean;
}
export type FeatureFlagEvaluator = (request: FeatureFlagEvaluationRequest) => Promise<boolean>;
export interface FeatureFlagsRefreshSubscription { close(): void; }
export type SubscribeToFeatureFlagRefresh = (onRefresh: () => void) => FeatureFlagsRefreshSubscription;
export interface FeatureFlagsProviderProps {
  readonly evaluate: FeatureFlagEvaluator;
  readonly subscribeToRefresh?: SubscribeToFeatureFlagRefresh;
  readonly onRefreshError?: (error: Error) => void;
  readonly children?: ReactNode;
}
export interface FeatureFlagState {
  readonly value: boolean;
  readonly isLoading: boolean;
  readonly error: Error | null;
  /** Re-evaluate only this flag, retaining its last known value while loading. */
  readonly refresh: () => void;
}
export interface FeatureFlagsActions {
  /** Re-evaluate every mounted flag under this provider. */
  readonly refresh: () => void;
}
interface FeatureFlagsContextValue {
  readonly evaluate: FeatureFlagEvaluator;
  readonly refreshAllRevision: number;
  readonly flagRefreshRevisions: ReadonlyMap<string, number>;
  readonly refreshAll: () => void;
  readonly refreshFlag: (flagKey: string) => void;
}
interface StoredFeatureFlagState {
  readonly identityKey: string;
  readonly requestKey: string;
  readonly value: boolean;
  readonly isLoading: boolean;
  readonly error: Error | null;
  readonly hasResult: boolean;
}
const FeatureFlagsReactContext = createContext<FeatureFlagsContextValue | null>(null);

function fingerprintContext(context: FeatureFlagEvaluationContext): string {
  try {
    const serialized = JSON.stringify(context);
    return typeof serialized === "string" ? serialized : "<unserializable-context>";
  } catch {
    return "<unserializable-context>";
  }
}

export function FeatureFlagsProvider({
  evaluate, subscribeToRefresh, onRefreshError, children,
}: FeatureFlagsProviderProps) {
  const [refreshAllRevision, setRefreshAllRevision] = useState(0);
  const [flagRefreshRevisions, setFlagRefreshRevisions] =
    useState<ReadonlyMap<string, number>>(() => new Map());
  const evaluateRef = useRef<FeatureFlagEvaluator>(evaluate);
  const onRefreshErrorRef = useRef<typeof onRefreshError>(onRefreshError);

  // Publish callback refs only after this render commits.
  useEffect(() => { evaluateRef.current = evaluate; }, [evaluate]);
  useEffect(() => { onRefreshErrorRef.current = onRefreshError; }, [onRefreshError]);

  // Keep evaluator identity stable so parent renders do not restart all flag hooks.
  const stableEvaluate = useCallback<FeatureFlagEvaluator>(
    (request) => evaluateRef.current(request), [],
  );
  const refreshAll = useCallback(() => {
    setRefreshAllRevision((revision) => revision + 1);
  }, []);
  const refreshFlag = useCallback((flagKey: string) => {
    setFlagRefreshRevisions((current) => {
      const next = new Map(current);
      next.set(flagKey, (current.get(flagKey) ?? 0) + 1);
      return next;
    });
  }, []);
  const reportRefreshError = useCallback((error: Error) => {
    try { onRefreshErrorRef.current?.(error); } catch {
      // Application callbacks must not break provider lifecycle work.
    }
  }, []);

  useEffect(
    () => startFeatureFlagRefreshSubscription(subscribeToRefresh, refreshAll, reportRefreshError),
    [subscribeToRefresh, refreshAll, reportRefreshError],
  );
  const value = useMemo(() => ({
    evaluate: stableEvaluate, refreshAllRevision, flagRefreshRevisions, refreshAll, refreshFlag,
  }), [stableEvaluate, refreshAllRevision, flagRefreshRevisions, refreshAll, refreshFlag]);
  return createElement(FeatureFlagsReactContext.Provider, { value }, children);
}

/** Access provider-wide refresh, which re-evaluates every mounted flag. */
export function useFeatureFlags(): FeatureFlagsActions {
  const value = useContext(FeatureFlagsReactContext);
  if (!value) throw new Error("useFeatureFlags must be rendered inside FeatureFlagsProvider.");
  return useMemo(() => ({ refresh: value.refreshAll }), [value.refreshAll]);
}

/**
 * Evaluates after hydration. SSR renders the caller default; stale results are
 * ignored after input changes or unmount. This hook's refresh is flag-scoped.
 */
export function useFeatureFlag(
  flagKey: string,
  context: FeatureFlagEvaluationContext,
  defaultValue: boolean,
): FeatureFlagState {
  const provider = useContext(FeatureFlagsReactContext);
  if (!provider) throw new Error("useFeatureFlag must be rendered inside FeatureFlagsProvider.");
  const contextFingerprint = useMemo(() => fingerprintContext(context), [context]);
  const identityKey = JSON.stringify([flagKey, contextFingerprint, defaultValue]);
  const requestKey = createFeatureFlagRequestKey(
    flagKey, contextFingerprint, defaultValue, provider.refreshAllRevision,
    provider.flagRefreshRevisions.get(flagKey) ?? 0,
  );
  const initialState: StoredFeatureFlagState = {
    identityKey, requestKey, value: defaultValue, isLoading: true, error: null, hasResult: false,
  };
  const [stored, setStored] = useState(initialState);
  const sameIdentity = stored.identityKey === identityKey;
  const requestChanged = stored.requestKey !== requestKey;
  const visible: StoredFeatureFlagState = sameIdentity ? {
    ...stored, requestKey,
    isLoading: requestChanged ? true : stored.isLoading,
    error: requestChanged ? null : stored.error,
  } : initialState;

  // biome-ignore lint/correctness/useExhaustiveDependencies: The effect keys semantic context changes through identityKey/requestKey, not the context object's reference.
  useEffect(() => {
    setStored((current) => current.identityKey === identityKey
      ? { ...current, requestKey, isLoading: true, error: null }
      : {
          identityKey, requestKey, value: defaultValue,
          isLoading: true, error: null, hasResult: false,
        });
    return startFeatureFlagEvaluation(
      provider.evaluate,
      { flagKey, context, defaultValue },
      (value) => setStored({
        identityKey, requestKey, value, isLoading: false, error: null, hasResult: true,
      }),
      (error) => setStored((current) => {
        const hasResult = current.identityKey === identityKey && current.hasResult;
        return {
          identityKey, requestKey,
          value: hasResult ? current.value : defaultValue,
          isLoading: false, error, hasResult,
        };
      }),
    );
  }, [provider.evaluate, flagKey, defaultValue, requestKey, identityKey]);

  const refresh = useCallback(() => provider.refreshFlag(flagKey), [provider.refreshFlag, flagKey]);
  return { value: visible.value, isLoading: visible.isLoading, error: visible.error, refresh };
}
