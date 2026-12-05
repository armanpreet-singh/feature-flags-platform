import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  FeatureFlagArchiveForm,
  FeatureFlagCreateForm,
  FeatureFlagEditForm,
  FeatureFlagEnvironmentRequestForm,
  ProjectCreateForm,
} from "@/components/dashboard-forms";
import {
  FeatureApiError,
  listFlagsForProject,
  listProjectsForActiveOrganization,
  type FeatureFlagSummary,
  type ProjectSummary,
} from "@/lib/feature-api";
import { auth } from "@/lib/auth";
import { isPlatformOperatorId } from "@/lib/operations-dashboard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata: Metadata = {
  title: "Feature dashboard | Feature Flags Platform",
  description: "Manage projects and project-scoped feature flags.",
};

interface DashboardPageProps {
  readonly searchParams: Promise<{
    readonly projectId?: string | string[];
    readonly notice?: string | string[];
  }>;
}

function getErrorMessage(error: unknown): string {
  return error instanceof FeatureApiError
    ? error.message
    : "The dashboard could not load. Refresh and try again.";
}

function formatCreatedDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Recently created"
    : `Created ${date.toLocaleDateString("en-IN")}`;
}

function FlagCard({
  flag,
  projectId,
}: {
  flag: FeatureFlagSummary;
  projectId: string;
}) {
  return (
    <article className="dashboard-flag-card">
      <div className="dashboard-flag-heading">
        <div>
          <code className="dashboard-flag-key">{flag.key}</code>
          <h3>{flag.name}</h3>
          {flag.description ? <p>{flag.description}</p> : null}
        </div>
        <time dateTime={flag.createdAt}>{formatCreatedDate(flag.createdAt)}</time>
      </div>

      <div className="dashboard-environment-list" role="group" aria-label="Environment states">
        {flag.environmentConfigs.length === 0 ? (
          <p className="dashboard-muted">
            No active environment configurations yet.
          </p>
        ) : (
          flag.environmentConfigs.map((configuration) => (
            <div
              className="dashboard-environment-state"
              key={configuration.environment.id}
            >
              <span>{configuration.environment.name}</span>
              <span
                className={
                  configuration.enabled
                    ? "dashboard-state dashboard-state-enabled"
                    : "dashboard-state"
                }
              >
                {configuration.enabled ? "Enabled" : "Disabled"}
              </span>
              <FeatureFlagEnvironmentRequestForm
                projectId={projectId}
                flagId={flag.id}
                environmentId={configuration.environment.id}
                flagKey={flag.key}
                environmentName={configuration.environment.name}
                enabled={configuration.enabled}
              />
            </div>
          ))
        )}
      </div>

      <p className="dashboard-approval-note">
        Environment changes are proposals, not immediate toggles. The current
        configuration stays active until the organization approval quorum is met.
        <Link href="/dashboard/approvals">Review approval requests</Link>.
      </p>

      <div className="dashboard-flag-actions">
        <FeatureFlagEditForm
          flag={{
            id: flag.id,
            name: flag.name,
            description: flag.description,
          }}
          projectId={projectId}
        />
        <FeatureFlagArchiveForm
          flagId={flag.id}
          flagKey={flag.key}
          projectId={projectId}
        />
      </div>
    </article>
  );
}

export default async function DashboardPage({
  searchParams,
}: DashboardPageProps) {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });

  if (!session) {
    redirect("/sign-in?callbackURL=%2Fdashboard");
  }

  const activeOrganizationId = session.session.activeOrganizationId;
  if (!activeOrganizationId) {
    redirect("/organizations");
  }

  const organizations = await auth.api.listOrganizations({
    headers: requestHeaders,
  });
  const activeOrganization = organizations.find(
    (organization) => organization.id === activeOrganizationId,
  );
  if (!activeOrganization) {
    redirect("/organizations");
  }

  const params = await searchParams;
  const requestedProjectId =
    typeof params.projectId === "string" ? params.projectId : null;
  const dashboardNotice =
    params.notice === "flag-archived" ? "Feature flag archived." : null;

  let projects: ProjectSummary[] = [];
  let projectsError: string | null = null;
  try {
    projects = await listProjectsForActiveOrganization();
  } catch (error) {
    if (error instanceof FeatureApiError && error.status === 401) {
      redirect("/sign-in?callbackURL=%2Fdashboard");
    }
    projectsError = getErrorMessage(error);
  }

  const selectedProject = requestedProjectId
    ? projects.find((project) => project.id === requestedProjectId) ?? null
    : null;

  let flags: FeatureFlagSummary[] = [];
  let flagsError: string | null = null;
  if (selectedProject) {
    try {
      flags = await listFlagsForProject(selectedProject.id);
    } catch (error) {
      if (error instanceof FeatureApiError && error.status === 401) {
        redirect("/sign-in?callbackURL=%2Fdashboard");
      }
      flagsError = getErrorMessage(error);
    }
  }

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link className="auth-brand" href="/">
          Feature Flags Platform
        </Link>
        <nav aria-label="Dashboard navigation">
          {isPlatformOperatorId(session.user.id) ? <Link href="/operations">Operations</Link> : null}
          <Link href="/dashboard/approvals">Approvals</Link>
          <Link href="/organizations">Switch organization</Link>
          <Link href="/profile">Profile</Link>
        </nav>
      </header>

      <section className="dashboard-intro" aria-labelledby="dashboard-title">
        <p className="eyebrow">Workspace / {activeOrganization.name}</p>
        <h1 id="dashboard-title">Feature dashboard</h1>
        <p>
          Choose a project to view its flags, or create a project to get started.
        </p>
      </section>

      {dashboardNotice ? (
        <p className="auth-notice" role="status">{dashboardNotice}</p>
      ) : null}

      <div className="dashboard-layout">
        <aside className="dashboard-panel" aria-labelledby="projects-title">
          <div className="dashboard-panel-heading">
            <div>
              <p className="eyebrow">Workspace</p>
              <h2 id="projects-title">Projects</h2>
            </div>
            <span className="dashboard-count">{projects.length}</span>
          </div>

          {projectsError ? (
            <p className="auth-error" role="alert">{projectsError}</p>
          ) : projects.length === 0 ? (
            <p className="dashboard-empty">
              No projects yet. Create one below to start managing feature flags.
            </p>
          ) : (
            <ul className="dashboard-project-list">
              {projects.map((project) => {
                const selected = project.id === selectedProject?.id;
                return (
                  <li key={project.id}>
                    <Link
                      aria-current={selected ? "page" : undefined}
                      className={
                        selected
                          ? "dashboard-project-link dashboard-project-link-active"
                          : "dashboard-project-link"
                      }
                      href={`/dashboard?projectId=${encodeURIComponent(project.id)}`}
                    >
                      <span>{project.name}</span>
                      <small>{project.slug}</small>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}

          {!projectsError ? <ProjectCreateForm /> : null}
        </aside>

        <section className="dashboard-panel" aria-labelledby="flags-title">
          {selectedProject ? (
            <>
              <div className="dashboard-panel-heading">
                <div>
                  <p className="eyebrow">Project / {selectedProject.slug}</p>
                  <h2 id="flags-title">{selectedProject.name} flags</h2>
                  <Link
                    className="dashboard-analytics-link"
                    href={`/dashboard/analytics?projectId=${encodeURIComponent(selectedProject.id)}`}
                  >
                    View analytics
                  </Link>
                </div>
                <span className="dashboard-count">{flags.length}</span>
              </div>

              {flagsError ? (
                <p className="auth-error" role="alert">{flagsError}</p>
              ) : flags.length === 0 ? (
                <p className="dashboard-empty">
                  This project does not have any active feature flags yet.
                </p>
              ) : (
                <div className="dashboard-flag-list">
                  {flags.map((flag) => (
                    <FlagCard
                      flag={flag}
                      key={flag.id}
                      projectId={selectedProject.id}
                    />
                  ))}
                </div>
              )}

              {!flagsError ? (
                <FeatureFlagCreateForm projectId={selectedProject.id} />
              ) : null}
            </>
          ) : requestedProjectId ? (
            <div className="dashboard-selection-empty">
              <p className="eyebrow">Project unavailable</p>
              <h2 id="flags-title">Project not found</h2>
              <p>
                This project is not available in the active organization. Select
                a project from the list to continue.
              </p>
            </div>
          ) : (
            <div className="dashboard-selection-empty">
              <p className="eyebrow">Feature flags</p>
              <h2 id="flags-title">Select a project</h2>
              <p>
                Project flags and their environment states will appear here.
              </p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
