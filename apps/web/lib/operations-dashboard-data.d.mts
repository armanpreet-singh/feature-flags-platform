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
