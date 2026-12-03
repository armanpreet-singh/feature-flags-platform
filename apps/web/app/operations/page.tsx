import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { isPlatformOperatorId, loadOperationsSnapshot, type OperationsCheck, type OperationsMetricsStatus } from "@/lib/operations-dashboard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata: Metadata = {
  title: "Operations | Feature Flags Platform",
  description: "Read-only platform operations snapshot for authorized operators.",
};

function statusLabel(status: OperationsCheck["status"]): string {
  switch (status) {
    case "healthy": return "Healthy";
    case "unavailable": return "Unavailable";
    case "not-configured": return "Not configured";
  }
}
function StatusPill({ status }: { status: OperationsCheck["status"] }) {
  return <span className={`operations-status operations-status-${status}`}>{statusLabel(status)}</span>;
}
function formatDuration(seconds: number | null, aboveHighest: boolean): string {
  if (aboveHighest) return "> 5 s";
  if (seconds === null) return "Not available";
  return seconds < 1 ? `${Math.round(seconds * 1_000)} ms` : `${seconds.toFixed(2)} s`;
}
function formatMetricStatus(status: OperationsMetricsStatus): string {
  switch (status) {
    case "available": return "Available";
    case "not-configured": return "Not configured";
    case "disabled": return "Disabled on API";
    case "unauthorized": return "Scrape credential rejected";
    case "rate-limited": return "Scrape rate limited";
    case "invalid-response": return "Invalid metrics response";
    case "unavailable": return "Unavailable";
  }
}
function formatNumber(value: number | null): string {
  return value === null ? "Not available" : new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
}
function HealthCard({ title, description, check }: { title: string; description: string; check: OperationsCheck }) {
  return (
    <article className="dashboard-panel operations-card">
      <div className="dashboard-panel-heading"><h2>{title}</h2><StatusPill status={check.status} /></div>
      <p>{description}</p>
      <dl className="operations-details">
        <div><dt>HTTP status</dt><dd>{check.httpStatus ?? "—"}</dd></div>
        <div><dt>Response time</dt><dd>{check.latencyMs === null ? "—" : `${check.latencyMs} ms`}</dd></div>
      </dl>
    </article>
  );
}

export default async function OperationsPage() {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) redirect("/sign-in?callbackURL=%2Foperations");
  if (!isPlatformOperatorId(session.user.id)) notFound();

  const snapshot = await loadOperationsSnapshot();
  const metricValues = snapshot.metrics.values;
  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link className="auth-brand" href="/">Feature Flags Platform</Link>
        <nav aria-label="Operations navigation"><Link href="/dashboard">Dashboard</Link><Link href="/profile">Profile</Link></nav>
      </header>
      <section className="dashboard-intro" aria-labelledby="operations-title">
        <p className="eyebrow">Platform operations</p>
        <h1 id="operations-title">Operations overview</h1>
        <p>Read-only point-in-time view of API process health and its opt-in HTTP metrics.</p>
      </section>
      <section className="operations-grid" aria-label="Service health">
        <HealthCard title="API liveness" description="Confirms the API process can serve requests; it does not check PostgreSQL." check={snapshot.liveness} />
        <HealthCard title="API readiness" description="Checks the API process and its PostgreSQL readiness dependency." check={snapshot.readiness} />
      </section>
      <section className="dashboard-panel operations-metrics" aria-labelledby="operations-metrics-title">
        <div className="dashboard-panel-heading">
          <div><p className="eyebrow">Protected scrape</p><h2 id="operations-metrics-title">HTTP metrics</h2></div>
          <span className="operations-metrics-status">{formatMetricStatus(snapshot.metrics.status)}</span>
        </div>
        {metricValues ? (
          <>
            <dl className="dashboard-analytics-summary">
              <div className="dashboard-analytics-metric"><dt>Requests since process start</dt><dd>{formatNumber(metricValues.requestCount)}</dd></div>
              <div className="dashboard-analytics-metric"><dt>HTTP 5xx responses</dt><dd>{formatNumber(metricValues.serverErrorCount)}</dd></div>
              <div className="dashboard-analytics-metric"><dt>5xx share of requests</dt><dd>{metricValues.serverErrorRatePercent === null ? "—" : `${metricValues.serverErrorRatePercent.toFixed(2)}%`}</dd></div>
              <div className="dashboard-analytics-metric"><dt>Active requests at scrape</dt><dd>{formatNumber(metricValues.activeRequests)}</dd></div>
              <div className="dashboard-analytics-metric"><dt>Estimated p95 upper bucket</dt><dd>{formatDuration(metricValues.estimatedP95UpperBoundSeconds, metricValues.p95AboveHighestBucket)}</dd></div>
            </dl>
            <p className="dashboard-analytics-note">Counts are process-local lifetime counters and reset when the API process restarts. The p95 value is a histogram bucket upper bound, not an exact percentile.</p>
          </>
        ) : (
          <p className="dashboard-analytics-empty">Metrics are not available. Check the web-side scrape credential and the API metrics configuration; no zero values are inferred from a missing scrape.</p>
        )}
      </section>
      <p className="dashboard-analytics-note operations-disclaimer">
        Snapshot observed at {snapshot.observedAt}. This page is not an alerting or paging system and does not establish production readiness. CPU/memory, deploy history, provider-level metrics and cross-process aggregation remain in the hosting provider&apos;s observability tools.
      </p>
    </main>
  );
}
