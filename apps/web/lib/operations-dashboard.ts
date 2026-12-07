import "server-only";

import { isPlatformOperator, loadOperationsSnapshotData } from "./operations-dashboard-data.mjs";
import type { OperationsMetrics } from "./operations-dashboard-data.mjs";

export type OperationsCheckStatus = "healthy" | "unavailable" | "not-configured";
export interface OperationsCheck {
  readonly status: OperationsCheckStatus;
  readonly httpStatus: number | null;
  readonly latencyMs: number | null;
}
export type OperationsMetricsStatus =
  | "available" | "not-configured" | "disabled" | "unauthorized"
  | "rate-limited" | "invalid-response" | "unavailable";
export interface OperationsSnapshot {
  readonly observedAt: string;
  readonly liveness: OperationsCheck;
  readonly readiness: OperationsCheck;
  readonly metrics: { readonly status: OperationsMetricsStatus; readonly values: OperationsMetrics | null };
}

export function isPlatformOperatorId(userId: string): boolean {
  return isPlatformOperator(userId, process.env.PLATFORM_OPERATOR_USER_IDS);
}

export async function loadOperationsSnapshot(): Promise<OperationsSnapshot> {
  return loadOperationsSnapshotData({
    environment: process.env,
    fetchImpl: fetch,
    now: () => new Date(),
    performanceNow: () => performance.now(),
  }) as Promise<OperationsSnapshot>;
}
