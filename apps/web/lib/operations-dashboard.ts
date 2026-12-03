import "server-only";

import { isPlatformOperator, parsePrometheusMetrics } from "./operations-dashboard-data.mjs";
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

const API_METRICS_TOKEN_PATTERN = /^[A-Za-z0-9._~-]{32,256}$/u;
const REQUEST_TIMEOUT_MS = 3_000;
const MAX_METRICS_BYTES = 512 * 1024;

export function isPlatformOperatorId(userId: string): boolean {
  return isPlatformOperator(userId, process.env.PLATFORM_OPERATOR_USER_IDS);
}

function getApiOrigin(): string | null {
  const configured = process.env.FEATURE_FLAGS_API_URL;
  if (!configured) return null;
  try {
    const url = new URL(configured);
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname ||
      url.username || url.password || (url.pathname !== "/" && url.pathname !== "") ||
      url.search || url.hash ||
      (process.env.NODE_ENV === "production" && url.protocol !== "https:")) return null;
    return url.origin;
  } catch { return null; }
}

async function checkHealth(origin: string, path: string): Promise<OperationsCheck> {
  const startedAt = performance.now();
  try {
    const response = await fetch(new URL(path, origin), {
      method: "GET",
      headers: { accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const latencyMs = Math.round(performance.now() - startedAt);
    const body: unknown = await response.json().catch(() => null);
    const healthy = response.ok && typeof body === "object" && body !== null &&
      "status" in body && body.status === "ok";
    return { status: healthy ? "healthy" : "unavailable", httpStatus: response.status, latencyMs };
  } catch { return { status: "unavailable", httpStatus: null, latencyMs: null }; }
}

async function loadMetrics(origin: string): Promise<OperationsSnapshot["metrics"]> {
  const token = process.env.OPS_DASHBOARD_API_METRICS_TOKEN;
  if (!token || !API_METRICS_TOKEN_PATTERN.test(token)) return { status: "not-configured", values: null };
  try {
    const response = await fetch(new URL("/metrics", origin), {
      method: "GET",
      headers: { accept: "text/plain", authorization: `Bearer ${token}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.status === 404) return { status: "disabled", values: null };
    if (response.status === 401 || response.status === 403) return { status: "unauthorized", values: null };
    if (response.status === 429) return { status: "rate-limited", values: null };
    if (!response.ok) return { status: "unavailable", values: null };
    const contentLength = Number(response.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_METRICS_BYTES) return { status: "invalid-response", values: null };
    const exposition = await response.text();
    if (exposition.length > MAX_METRICS_BYTES) return { status: "invalid-response", values: null };
    const values = parsePrometheusMetrics(exposition);
    return values ? { status: "available", values } : { status: "invalid-response", values: null };
  } catch { return { status: "unavailable", values: null }; }
}

export async function loadOperationsSnapshot(): Promise<OperationsSnapshot> {
  const observedAt = new Date().toISOString();
  const origin = getApiOrigin();
  if (!origin) {
    const unconfigured: OperationsCheck = { status: "not-configured", httpStatus: null, latencyMs: null };
    return { observedAt, liveness: unconfigured, readiness: unconfigured, metrics: { status: "not-configured", values: null } };
  }
  const [liveness, readiness, metrics] = await Promise.all([
    checkHealth(origin, "/health"),
    checkHealth(origin, "/health/ready"),
    loadMetrics(origin),
  ]);
  return { observedAt, liveness, readiness, metrics };
}
