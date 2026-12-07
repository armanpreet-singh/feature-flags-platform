export interface OperationsMetrics {
  readonly requestCount: number;
  readonly serverErrorCount: number;
  readonly serverErrorRatePercent: number | null;
  readonly estimatedP95UpperBoundSeconds: number | null;
  readonly p95AboveHighestBucket: boolean;
  readonly activeRequests: number | null;
}
export function parsePlatformOperatorUserIds(value: unknown): string[];
export function isPlatformOperator(userId: unknown, configuredUserIds: unknown): boolean;
export function parsePrometheusMetrics(exposition: unknown): OperationsMetrics | null;
export interface OperationsSnapshotCheck {
  readonly status: "healthy" | "unavailable" | "not-configured";
  readonly httpStatus: number | null;
  readonly latencyMs: number | null;
}
export interface OperationsSnapshotData {
  readonly observedAt: string;
  readonly liveness: OperationsSnapshotCheck;
  readonly readiness: OperationsSnapshotCheck;
  readonly metrics: {
    readonly status:
      | "available"
      | "not-configured"
      | "disabled"
      | "unauthorized"
      | "rate-limited"
      | "invalid-response"
      | "unavailable";
    readonly values: OperationsMetrics | null;
  };
}
export interface OperationsSnapshotEnvironment {
  readonly NODE_ENV?: string;
  readonly FEATURE_FLAGS_API_URL?: string;
  readonly OPS_DASHBOARD_API_METRICS_TOKEN?: string;
}
export interface OperationsSnapshotLoaderOptions {
  readonly environment: OperationsSnapshotEnvironment;
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => Date;
  readonly performanceNow?: () => number;
}
export function loadOperationsSnapshotData(
  options: OperationsSnapshotLoaderOptions,
): Promise<OperationsSnapshotData>;
