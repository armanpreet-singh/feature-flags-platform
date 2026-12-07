import "server-only";

import { isPlatformOperator, loadOperationsSnapshotData } from "./operations-dashboard-data.mjs";
import type { OperationsMetrics, OperationsSnapshotData } from "./operations-dashboard-data.mjs";

export type OperationsCheckStatus = OperationsSnapshotData["liveness"]["status"];
export type OperationsCheck = OperationsSnapshotData["liveness"];
export type OperationsMetricsStatus = OperationsSnapshotData["metrics"]["status"];
export type OperationsSnapshot = OperationsSnapshotData;

export function isPlatformOperatorId(userId: string): boolean {
  return isPlatformOperator(userId, process.env.PLATFORM_OPERATOR_USER_IDS);
}

export function loadOperationsSnapshot(): Promise<OperationsSnapshot> {
  return loadOperationsSnapshotData({
    environment: process.env,
    fetchImpl: fetch,
    now: () => new Date(),
    performanceNow: () => performance.now(),
  });
}
