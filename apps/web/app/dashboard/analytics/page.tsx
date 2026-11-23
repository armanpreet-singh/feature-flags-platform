import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  FeatureApiError,
  getDailyStatsForEnvironment,
  listEnvironmentsForProject,
  listProjectsForActiveOrganization,
  type EnvironmentAnalyticsStats,
  type EnvironmentSummary,
  type ProjectSummary,
} from "@/lib/feature-api";
import { resolveAnalyticsFilters } from "@/lib/analytics-input.mjs";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata: Metadata = {
  title: "Analytics | Feature Flags Platform",
  description: "Read-only daily feature-flag analytics for project environments.",
};

type SearchValue = string | string[] | undefined;

interface AnalyticsPageProps {
  readonly searchParams: Promise<{
    readonly projectId?: SearchValue;
    readonly environmentId?: SearchValue;
    readonly from?: SearchValue;
    readonly to?: SearchValue;
    readonly flagKey?: SearchValue;
  }>;
}

function singleValue(value: SearchValue): string | null {
  return typeof value === "string" ? value : null;
}

function getErrorMessage(error: unknown): string {
  return error instanceof FeatureApiError
    ? error.message
    : "Analytics could not be loaded. Refresh and try again.";
}

function formatCount(value: string): string {
  try {
    return new Intl.NumberFormat("en-IN").format(BigInt(value));
  } catch {
    return value;
  }
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="dashboard-analytics-metric">
      <dt>{label}</dt>
      <dd>{formatCount(value)}</dd>
    </div>
  );
}

function EmptyState({ children }: { children: ReactNode }) {
  return <p className="dashboard-analytics-empty">{children}</p>;
}

export default async function AnalyticsPage({ searchParams }: AnalyticsPageProps) {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });

  if (!session) {
    redirect("/sign-in?callbackURL=%2Fdashboard%2Fanalytics");
  }

  const activeOrganizationId = session.session.activeOrganizationId;
  if (!activeOrganizationId) redirect("/organizations");

  const organizations = await auth.api.listOrganizations({ headers: requestHeaders });
  const activeOrganization = organizations.find(
    (organization) => organization.id === activeOrganizationId,
  );
  if (!activeOrganization) redirect("/organizations");

  const params = await searchParams;
  let projects: ProjectSummary[] = [];
  let projectsError: string | null = null;
  try {
    projects = await listProjectsForActiveOrganization();
  } catch (error) {
    if (error instanceof FeatureApiError && error.status === 401) {
      redirect("/sign-in?callbackURL=%2Fdashboard%2Fanalytics");
    }
    projectsError = getErrorMessage(error);
  }

  const requestedProjectId = singleValue(params.projectId);
  const invalidProjectParam =
    params.projectId !== undefined && requestedProjectId === null;
  const selectedProject = invalidProjectParam
    ? null
    : requestedProjectId === null
      ? projects[0] ?? null
      : projects.find((project) => project.id === requestedProjectId) ?? null;

  let environments: EnvironmentSummary[] = [];
  let environmentsError: string | null = null;
  if (selectedProject) {
    try {
      environments = await listEnvironmentsForProject(selectedProject.id);
    } catch (error) {
      if (error instanceof FeatureApiError && error.status === 401) {
        redirect("/sign-in?callbackURL=%2Fdashboard%2Fanalytics");
      }
      environmentsError = getErrorMessage(error);
    }
  }

  const requestedEnvironmentId = singleValue(params.environmentId);
  const invalidEnvironmentParam =
    params.environmentId !== undefined && requestedEnvironmentId === null;
  const selectedEnvironment = invalidEnvironmentParam
    ? null
    : requestedEnvironmentId === null
      ? environments[0] ?? null
      : environments.find((environment) => environment.id === requestedEnvironmentId) ??
        environments[0] ??
        null;

  const filters = resolveAnalyticsFilters({
    from: params.from,
    to: params.to,
    flagKey: params.flagKey,
  });

  let analytics: EnvironmentAnalyticsStats | null = null;
  let analyticsError: string | null = null;
  if (selectedProject && selectedEnvironment && filters.success) {
    try {
      analytics = await getDailyStatsForEnvironment(
        selectedProject.id,
        selectedEnvironment.id,
        filters.filters,
      );
    } catch (error) {
      if (error instanceof FeatureApiError && error.status === 401) {
        redirect("/sign-in?callbackURL=%2Fdashboard%2Fanalytics");
      }
      analyticsError = getErrorMessage(error);
    }
  }

  const rangeFrom = typeof params.from === "string"
    ? params.from
    : filters.success ? filters.filters.from : "";
  const rangeTo = typeof params.to === "string"
    ? params.to
    : filters.success ? filters.filters.to : "";
  const flagKeyValue = typeof params.flagKey === "string" ? params.flagKey : "";

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link className="auth-brand" href="/">
          Feature Flags Platform
        </Link>
        <nav aria-label="Dashboard navigation">
          <Link href="/dashboard">Dashboard</Link>
          <Link href="/organizations">Switch organization</Link>
          <Link href="/profile">Profile</Link>
        </nav>
      </header>

      <section className="dashboard-intro" aria-labelledby="analytics-title">
        <p className="eyebrow">Workspace / {activeOrganization.name}</p>
        <h1 id="analytics-title">Environment analytics</h1>
        <p>Read-only daily evaluation and exposure aggregates for a project environment.</p>
      </section>

      {projectsError ? <p className="auth-error" role="alert">{projectsError}</p> : null}

      {projects.length === 0 && !projectsError ? (
        <EmptyState>
          This organization has no projects yet. <Link href="/dashboard">Create a project</Link> before viewing analytics.
        </EmptyState>
      ) : null}

      {projects.length > 0 ? (
        <>
          <form action="/dashboard/analytics" className="dashboard-analytics-filters" method="get">
            <label className="dashboard-field">
              <span>Project</span>
              <select defaultValue={selectedProject?.id ?? ""} name="projectId" required>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>{project.name}</option>
                ))}
              </select>
            </label>

            <label className="dashboard-field">
              <span>Environment</span>
              <select
                defaultValue={selectedEnvironment?.id ?? ""}
                name="environmentId"
                required
              >
                {environments.length === 0 ? (
                  <option value="">No active environments</option>
                ) : environments.map((environment) => (
                  <option key={environment.id} value={environment.id}>
                    {environment.name} ({environment.key})
                  </option>
                ))}
              </select>
            </label>

            <label className="dashboard-field">
              <span>From (UTC)</span>
              <input defaultValue={rangeFrom} name="from" type="date" />
            </label>

            <label className="dashboard-field">
              <span>To (UTC)</span>
              <input defaultValue={rangeTo} name="to" type="date" />
            </label>

            <label className="dashboard-field">
              <span>Flag key <span className="dashboard-optional">(optional)</span></span>
              <input
                autoCapitalize="none"
                autoComplete="off"
                maxLength={63}
                name="flagKey"
                pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                placeholder="all flags"
                defaultValue={flagKeyValue}
              />
            </label>

            <button className="dashboard-submit" type="submit">Apply filters</button>
            <p className="dashboard-analytics-note">
              Choose a date range of up to 31 inclusive UTC calendar days.
            </p>
          </form>

          {invalidProjectParam || (requestedProjectId !== null && !selectedProject) ? (
            <p className="auth-error" role="alert">The requested project is not available in this organization.</p>
          ) : null}

          {selectedProject && environmentsError ? (
            <p className="auth-error" role="alert">{environmentsError}</p>
          ) : null}

          {selectedProject && !environmentsError && environments.length === 0 ? (
            <EmptyState>This project has no active environments to report on.</EmptyState>
          ) : null}

          {selectedProject && environments.length > 0 && invalidEnvironmentParam ? (
            <p className="auth-error" role="alert">Choose one environment from this project.</p>
          ) : null}

          {selectedProject && environments.length > 0 && requestedEnvironmentId !== null && !selectedEnvironment ? (
            <p className="auth-error" role="alert">The selected environment is not available in this project.</p>
          ) : null}

          {!filters.success ? (
            <p className="auth-error" role="alert">{filters.message}</p>
          ) : null}

          {analyticsError ? <p className="auth-error" role="alert">{analyticsError}</p> : null}

          {selectedProject && selectedEnvironment && analytics ? (
            <section aria-labelledby="analytics-results-title">
              <div className="dashboard-panel-heading">
                <div>
                  <p className="eyebrow">Project / {selectedProject.slug}</p>
                  <h2 id="analytics-results-title">{selectedEnvironment.name} analytics</h2>
                  <p className="dashboard-muted">
                    {analytics.from} to {analytics.to} UTC
                    {filters.success && filters.filters.flagKey ? ` · Flag: ${filters.filters.flagKey}` : ""}
                  </p>
                </div>
                <span className="dashboard-count">{analytics.daily.length} rows</span>
              </div>

              <dl className="dashboard-analytics-summary">
                <Metric label="Evaluations" value={analytics.totals.evaluationCount} />
                <Metric label="Enabled evaluations" value={analytics.totals.enabledEvaluationCount} />
                <Metric label="Disabled evaluations" value={analytics.totals.disabledEvaluationCount} />
                <Metric label="Exposures" value={analytics.totals.exposureCount} />
              </dl>

              {analytics.daily.length === 0 ? (
                <EmptyState>
                  No rollup rows exist for this environment and date range. Analytics reads precomputed daily rollups; an operator must run the documented bounded aggregation command to refresh them.
                </EmptyState>
              ) : (
                <div className="dashboard-analytics-table-wrap">
                  <table className="dashboard-analytics-table">
                    <thead>
                      <tr>
                        <th scope="col">UTC date</th>
                        <th scope="col">Flag</th>
                        <th scope="col">Evaluations</th>
                        <th scope="col">Enabled</th>
                        <th scope="col">Disabled</th>
                        <th scope="col">Exposures</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.daily.map((row) => (
                        <tr key={`${row.date}:${row.flagKey}`}>
                          <td>{row.date}</td>
                          <td><code>{row.flagKey}</code></td>
                          <td>{formatCount(row.evaluationCount)}</td>
                          <td>{formatCount(row.enabledEvaluationCount)}</td>
                          <td>{formatCount(row.disabledEvaluationCount)}</td>
                          <td>{formatCount(row.exposureCount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="dashboard-analytics-note">
                Counts are environment-scoped aggregates. Raw events and subject identifiers are not exposed in this view.
              </p>
            </section>
          ) : null}
        </>
      ) : null}
    </main>
  );
}
