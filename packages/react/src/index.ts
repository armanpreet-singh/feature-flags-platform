"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { FeatureFlagsContext } from "@feature-flags/contracts/sdk";

/** Serializable request passed to an application-owned server evaluator. */
export interface FeatureFlagEvaluationRequest {
  readonly flagKey: string;
  readonly context: FeatureFlagsContext;
  readonly defaultValue: boolean;
}

/**
 * The application supplies a server action or same-origin proxy adapter.
 * The browser binding never accepts or stores an evaluation credential.
 */
export type FeatureFlagEvaluator = (
  request: FeatureFlagEvaluationRequest,
) => Promise<boolean>;

export interface FeatureFlagsRefreshSubscription {
  close(): void;
}

/** Optional browser-safe refresh adapter for an application-owned refresh channel. */
export type SubscribeToFeatureFlagRefresh = (
  onRefresh: () => void,
) => FeatureFlagsRefreshSubscription;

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
  /** Re-run this flag evaluation through the configured application adapter. */
  readonly refresh: () => void;
}

interface FeatureFlagsContextValue {
  readonly evaluate: FeatureFlagEvaluator;
  readonly refreshRevision: number;
  readonly refresh: () => void;
}

interface StoredFeatureFlagState {
  readonly requestKey: string;
  readonly value: boolean;
  readonly isLoading: boolean;
  readonly error: Error | null;
}

const FeatureFlagsReactContext = createContext<FeatureFlagsContextValue | null>(null);

function normalizeError(error: unknown): Error {
  return error instanceof Error
    ? error
    : new Error("Feature flag evaluation failed.");
}

function fingerprintContext(context: FeatureFlagsContext): string {
  try {
    const serialized = JSON.stringify(context);
    return typeof serialized === "string" ? serialized : "<unserializable-context>";
  } catch {
    return "<unserializable-context>";
  }
}

/**
 * Provider for client-rendered React UI. The evaluator must be an application-
 * owned server action or same-origin authenticated proxy, never a raw SDK client.
 */
export function FeatureFlagsProvider({
  evaluate,
  subscribeToRefresh,
  onRefreshError,
  children,
}: FeatureFlagsProviderProps) {
  const [refreshRevision, setRefreshRevision] = useState(0);
  const onRefreshErrorRef = useRef<typeof onRefreshError>(onRefreshError);
  onRefreshErrorRef.current = onRefreshError;

  const refresh = useCallback(() => {
    setRefreshRevision((revision) => revision + 1);
  }, []);

  useEffect(() => {
    if (!subscribeToRefresh) return undefined;

    let subscription: FeatureFlagsRefreshSubscription | undefined;
    try {
      subscription = subscribeToRefresh(refresh);
    } catch (error) {
      try {
        onRefreshErrorRef.current?.(normalizeError(error));
      } catch {
        // Keep application error handlers isolated from the provider lifecycle.
      }
    }

    return () => subscription?.close();
  }, [subscribeToRefresh, refresh]);

  const value = useMemo(
    () => ({ evaluate, refreshRevision, refresh }),
    [evaluate, refreshRevision, refresh],
  );

  return createElement(FeatureFlagsReactContext.Provider, { value }, children);
}

/** Access the provider's manual refresh operation. */
export function useFeatureFlags(): Pick<FeatureFlagsContextValue, "refresh"> {
  const value = useContext(FeatureFlagsReactContext);
  if (!value) {
    throw new Error("useFeatureFlags must be rendered inside FeatureFlagsProvider.");
  }
  return { refresh: value.refresh };
}

/**
 * Evaluate a Boolean flag after hydration. During SSR the caller's default is
 * rendered; stale async results are ignored when inputs change or the hook unmounts.
 */
export function useFeatureFlag(
  flagKey: string,
  context: FeatureFlagsContext,
  defaultValue: boolean,
): FeatureFlagState {
  const provider = useContext(FeatureFlagsReactContext);
  if (!provider) {
    throw new Error("useFeatureFlag must be rendered inside FeatureFlagsProvider.");
  }

  const contextFingerprint = fingerprintContext(context);
  const requestKey = JSON.stringify([
    flagKey,
    contextFingerprint,
    defaultValue,
    provider.refreshRevision,
  ]);
  const initialState: StoredFeatureFlagState = {
    requestKey,
    value: defaultValue,
    isLoading: true,
    error: null,
  };
  const [stored, setStored] = useState(initialState);
  const visible = stored.requestKey === requestKey ? stored : initialState;

  useEffect(() => {
    let active = true;
    setStored(initialState);

    void Promise.resolve()
      .then(() => provider.evaluate({ flagKey, context, defaultValue }))
      .then((value) => {
        if (!active) return;
        if (typeof value !== "boolean") {
          throw new TypeError("Feature flag evaluator must resolve to a Boolean.");
        }
        setStored({
          requestKey,
          value,
          isLoading: false,
          error: null,
        });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setStored({
          requestKey,
          value: defaultValue,
          isLoading: false,
          error: normalizeError(error),
        });
      });

    return () => {
      active = false;
    };
  }, [provider.evaluate, provider.refresh, flagKey, contextFingerprint, defaultValue, requestKey]);

  return {
    value: visible.value,
    isLoading: visible.isLoading,
    error: visible.error,
    refresh: provider.refresh,
  };
}
