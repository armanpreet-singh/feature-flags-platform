import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  approveApprovalRequestAction,
  rejectApprovalRequestAction,
} from "@/app/dashboard/actions";
import {
  ApprovalCancellationForm,
  ApprovalDelegationManagement,
  ApprovalPolicyForm,
  type ApprovalDelegationDashboardItem,
} from "@/components/dashboard-forms";
import {
  FeatureApiError,
  getApprovalPolicyForActiveOrganization,
  listApprovalDelegationsForActiveOrganization,
  listApprovalRequestsForActiveOrganization,
  type ApprovalDelegation,
  type ApprovalPolicy,
  type ApprovalRequest,
} from "@/lib/feature-api";
import {
  canRequesterCancelApprovalRequest,
  getApprovalErrorNotice,
  getApprovalExpiryPresentation,
  getApprovalNotice,
  getApprovalRequesterLabel,
  parseApprovalFilters,
  summarizeApprovalConfiguration,
} from "@/lib/approval-dashboard.mjs";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata: Metadata = {
  title: "Approvals | Feature Flags Platform",
  description: "Review proposed feature-flag environment changes.",
};

type SearchValue = string | string[] | undefined;

interface ApprovalPageProps {
  readonly searchParams: Promise<{
    readonly status?: SearchValue;
    readonly cursor?: SearchValue;
    readonly notice?: SearchValue;
    readonly error?: SearchValue;
  }>;
}

function singleValue(value: SearchValue): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }) + " UTC";
}

function getErrorMessage(error: unknown): string {
  if (error instanceof FeatureApiError && error.status === 403) {
    return "Approval requests are available to organization owners and admins. Your current organization role cannot read this inbox.";
  }
  return error instanceof FeatureApiError
    ? error.message
    : "Approval requests could not be loaded. Refresh and try again.";
}

function StatusLink({
  status,
  current,
  label,
}: {
  status: "pending" | "approved" | "rejected" | "cancelled" | "expired" | "all";
  current: string;
  label: string;
}) {
  const href = status === "pending"
    ? "/dashboard/approvals"
    : "/dashboard/approvals?status=" + status;
  return (
    <Link
      aria-current={status === current ? "page" : undefined}
      className={
        status === current
          ? "dashboard-approval-filter dashboard-approval-filter-active"
          : "dashboard-approval-filter"
      }
      href={href}
    >
      {label}
    </Link>
  );
}

function ApprovalCard({
  request,
  currentSubject,
}: {
  request: ApprovalRequest;
  currentSubject: string;
}) {
  const summary = summarizeApprovalConfiguration(request.requestedState);
  const expiry = getApprovalExpiryPresentation(request.status);
  const isOwnRequest = request.requestedBy === currentSubject;
  const canDecide = request.status === "pending" && !isOwnRequest;
  const canCancel = canRequesterCancelApprovalRequest(request, currentSubject);
  const statusLabel =
    request.status.charAt(0).toUpperCase() + request.status.slice(1);

  return (
    <article className="dashboard-approval-card">
      <div className="dashboard-approval-card-heading">
        <div>
          <p className="eyebrow">Proposed configuration</p>
          <h2>{summary.enabledLabel} · {summary.rolloutLabel}</h2>
          <p className="dashboard-muted">
            {summary.targetingLabel}
          </p>
        </div>
        <span className={
          request.status === "pending"
            ? "dashboard-state dashboard-approval-state-pending"
            : "dashboard-state"
        }>
          {statusLabel}
        </span>
      </div>

      <dl className="dashboard-approval-details">
        <div>
          <dt>Requested by</dt>
          <dd>{getApprovalRequesterLabel(request.requestedBy, currentSubject)}</dd>
        </div>
        <div>
          <dt>Approval progress</dt>
          <dd>{request.approvalCount} of {request.requiredApprovals} required approvals</dd>
        </div>
        <div>
          <dt>Project</dt>
          <dd><code>{request.projectId.slice(0, 8)}</code></dd>
        </div>
        <div>
          <dt>Flag</dt>
          <dd><code>{request.flagId.slice(0, 8)}</code></dd>
        </div>
        <div>
          <dt>Environment</dt>
          <dd><code>{request.environmentId.slice(0, 8)}</code></dd>
        </div>
        <div>
          <dt>Submitted</dt>
          <dd>{formatDate(request.createdAt)}</dd>
        </div>
        {request.decidedAt ? (
          <div>
            <dt>Decided</dt>
            <dd>{formatDate(request.decidedAt)}</dd>
          </div>
        ) : null}
        {request.cancelledAt ? (
          <div>
            <dt>Cancelled</dt>
            <dd>{formatDate(request.cancelledAt)}</dd>
          </div>
        ) : null}
        <div>
          <dt>{expiry.deadlineLabel}</dt>
          <dd>{formatDate(request.expiresAt)}</dd>
        </div>
        {request.expiredAt ? (
          <div>
            <dt>{expiry.expiredLabel}</dt>
            <dd>{formatDate(request.expiredAt)}</dd>
          </div>
        ) : null}
      </dl>

      <p className="dashboard-approval-note">
        <Link href={`/dashboard?projectId=${encodeURIComponent(request.projectId)}`}>
          Open project flag and environment details
        </Link>
      </p>

      {request.status === "pending" && isOwnRequest ? (
        <p className="dashboard-approval-note">
          You submitted this request. Another eligible organization owner or admin
          must decide it, or you can cancel it while it is still pending.
        </p>
      ) : null}
      {expiry.expiredNotice ? (
        <p className="dashboard-approval-note">{expiry.expiredNotice}</p>
      ) : null}

      {canDecide ? (
        <div className="dashboard-approval-actions">
          <form action={approveApprovalRequestAction}>
            <input name="approvalRequestId" type="hidden" value={request.id} />
            <button className="dashboard-submit" type="submit">
              Approve
            </button>
          </form>
          <form action={rejectApprovalRequestAction}>
            <input name="approvalRequestId" type="hidden" value={request.id} />
            <button className="dashboard-danger-submit" type="submit">
              Reject
            </button>
          </form>
        </div>
      ) : null}
      {canCancel ? (
        <div className="dashboard-approval-actions">
          <ApprovalCancellationForm approvalRequestId={request.id} />
        </div>
      ) : null}

      <p className="dashboard-approval-note">
        Approval applies the complete proposed configuration only when the required
        independent quorum is reached. Rejection leaves the active configuration unchanged.
      </p>
    </article>
  );
}

export default async function ApprovalDashboardPage({
  searchParams,
}: ApprovalPageProps) {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });

  if (!session) {
    redirect("/sign-in?callbackURL=%2Fdashboard%2Fapprovals");
  }

  const organizationId = session.session.activeOrganizationId;
  if (!organizationId) redirect("/organizations");

  const organizations = await auth.api.listOrganizations({ headers: requestHeaders });
  const activeOrganization = organizations.find(
    (organization) => organization.id === organizationId,
  );
  if (!activeOrganization) redirect("/organizations");

  let memberRoles: string[] = [];
  try {
    const activeMember = await auth.api.getActiveMemberRole({ headers: requestHeaders });
    memberRoles = activeMember.role.split(",").map((role) => role.trim());
  } catch {
    // The API remains the authorization boundary. Missing role context hides
    // management controls but does not invent permissions for the current user.
  }
  const isOrganizationOwner = memberRoles.includes("owner");
  const canCreateDelegation =
    isOrganizationOwner || memberRoles.includes("admin");

  const params = await searchParams;
  const filters = parseApprovalFilters({
    status: params.status,
    cursor: params.cursor,
  });
  const requestedNotice = getApprovalNotice(singleValue(params.notice));
  const requestedError = getApprovalErrorNotice(singleValue(params.error));

  let policy: ApprovalPolicy | null = null;
  let delegations: ApprovalDelegationDashboardItem[] = [];
  let delegationLoadError: string | null = null;
  let requests: ApprovalRequest[] = [];
  let hasMore = false;
  let nextCursor: string | null = null;
  let loadError: string | null = null;

  try {
    policy = await getApprovalPolicyForActiveOrganization();
  } catch (error) {
    if (error instanceof FeatureApiError && error.status === 401) {
      redirect("/sign-in?callbackURL=%2Fdashboard%2Fapprovals");
    }
    // Approval policy management/read is owner-only. Members can still load
    // their request-scoped inbox and their own delegation records.
    if (!(error instanceof FeatureApiError && error.status === 403)) {
      loadError = getErrorMessage(error);
    }
  }

  try {
    const delegationPage = await listApprovalDelegationsForActiveOrganization();
    delegations = delegationPage.delegations.map((delegation): ApprovalDelegationDashboardItem => {
      const isGrantor = delegation.delegatorSubject === session.user.id;
      const isDelegate = delegation.delegateSubject === session.user.id;
      const isOpen = delegation.status === "pending" || delegation.status === "active";
      return {
        id: delegation.id,
        directionLabel: isGrantor
          ? "Outgoing delegation"
          : isDelegate
            ? "Incoming delegation"
            : "Organization delegation",
        summary: isGrantor
          ? "You delegated approval authority to another organization member."
          : isDelegate
            ? "Another organization member delegated approval authority to you."
            : "A member delegated approval authority within this organization.",
        status: delegation.status,
        durationDays: delegation.durationDays,
        createdAt: delegation.createdAt,
        expiresAt: delegation.expiresAt,
        acceptedAt: delegation.acceptedAt,
        canAccept: delegation.status === "pending" && isDelegate,
        canDecline: delegation.status === "pending" && isDelegate,
        canRevoke: isOpen && (isGrantor || isOrganizationOwner),
      };
    });
  } catch (error) {
    if (error instanceof FeatureApiError && error.status === 401) {
      redirect("/sign-in?callbackURL=%2Fdashboard%2Fapprovals");
    }
    delegationLoadError = "Approval delegations could not be loaded. Refresh and try again.";
  }

  if (filters.success && !loadError) {
    try {
      const page = await listApprovalRequestsForActiveOrganization(filters.filters);
      requests = page.requests;
      hasMore = page.page.hasMore;
      nextCursor = page.page.nextCursor;
    } catch (error) {
      if (error instanceof FeatureApiError && error.status === 401) {
        redirect("/sign-in?callbackURL=%2Fdashboard%2Fapprovals");
      }
      loadError = getErrorMessage(error);
    }
  }

  const currentStatus = filters.success ? filters.status : "pending";

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link className="auth-brand" href="/">Feature Flags Platform</Link>
        <nav aria-label="Dashboard navigation">
          <Link href="/dashboard">Dashboard</Link>
          <Link href="/dashboard/analytics">Analytics</Link>
          <Link href="/organizations">Switch organization</Link>
          <Link href="/profile">Profile</Link>
        </nav>
      </header>

      <section className="dashboard-intro" aria-labelledby="approvals-title">
        <p className="eyebrow">Workspace / {activeOrganization.name}</p>
        <h1 id="approvals-title">Approval requests</h1>
        <p>
          Review proposed environment configuration changes. The active flag
          configuration changes only after the required independent approvals.
        </p>
      </section>

      {requestedNotice ? <p className="auth-notice" role="status">{requestedNotice}</p> : null}
      {requestedError ? <p className="auth-error" role="alert">{requestedError}</p> : null}

      {policy ? (
        <section className="dashboard-panel dashboard-approval-policy" aria-labelledby="approval-policy-title">
          <div className="dashboard-panel-heading">
            <div>
              <p className="eyebrow">Organization controls</p>
              <h2 id="approval-policy-title">Approval policy</h2>
            </div>
            <span className="dashboard-count" title="Current required independent approvals">
              {policy.requiredApprovals}
            </span>
          </div>
          <p className="dashboard-approval-note">
            New requests require {policy.requiredApprovals} independent
            approval{policy.requiredApprovals === 1 ? "" : "s"} and expire after{" "}
            {policy.requestExpiryDays} days. The requester cannot count toward
            the quorum. Policy changes apply only to new requests; existing requests
            keep their saved quorum and expiry deadline.
          </p>
          <ApprovalPolicyForm
            approvalDelegationEnabled={policy.approvalDelegationEnabled}
            requestExpiryDays={policy.requestExpiryDays}
            requiredApprovals={policy.requiredApprovals}
          />
        </section>
      ) : null}

      <ApprovalDelegationManagement
        canCreate={canCreateDelegation}
        delegationEnabled={policy?.approvalDelegationEnabled ?? null}
        delegations={delegations}
        loadError={delegationLoadError}
      />

      <section className="dashboard-panel dashboard-approval-inbox" aria-labelledby="approval-inbox-title">
        <div className="dashboard-panel-heading">
          <div>
            <p className="eyebrow">Organization controls</p>
            <h2 id="approval-inbox-title">Approval inbox</h2>
          </div>
          {policy ? (
            <span className="dashboard-count" title="Required independent approvals">
              {policy.requiredApprovals}
            </span>
          ) : null}
        </div>

        {policy ? (
          <p className="dashboard-approval-note">
            Current policy: {policy.requiredApprovals} independent approval
            {policy.requiredApprovals === 1 ? "" : "s"} and a {policy.requestExpiryDays}-day
            review window. Each request keeps the quorum and expiry deadline that
            were active when it was submitted.
          </p>
        ) : null}

        <div className="dashboard-approval-filters" aria-label="Filter approval requests">
          <StatusLink status="pending" current={currentStatus} label="Pending" />
          <StatusLink status="all" current={currentStatus} label="All" />
          <StatusLink status="approved" current={currentStatus} label="Approved" />
          <StatusLink status="rejected" current={currentStatus} label="Rejected" />
          <StatusLink status="cancelled" current={currentStatus} label="Cancelled" />
          <StatusLink status="expired" current={currentStatus} label="Expired" />
        </div>

        {!filters.success ? (
          <p className="auth-error" role="alert">{filters.message}</p>
        ) : null}
        {loadError ? <p className="auth-error" role="alert">{loadError}</p> : null}

        {filters.success && !loadError && requests.length === 0 ? (
          <p className="dashboard-analytics-empty">
            No {filters.status === "all" ? "" : filters.status + " "}approval requests
            were found for this organization and filter.
          </p>
        ) : null}

        {filters.success && !loadError && requests.length > 0 ? (
          <div className="dashboard-approval-list">
            {requests.map((request) => (
              <ApprovalCard
                currentSubject={session.user.id}
                key={request.id}
                request={request}
              />
            ))}
          </div>
        ) : null}

        {filters.success && !loadError && hasMore && nextCursor ? (
          <p className="dashboard-approval-pagination">
            <Link
              href={
                "/dashboard/approvals?" +
                new URLSearchParams({
                  ...(filters.status === "all" ? {} : { status: filters.status }),
                  cursor: nextCursor,
                }).toString()
              }
            >
              Next page
            </Link>
          </p>
        ) : null}
      </section>

      <p className="dashboard-approval-note">
        Decision eligibility and requester self-approval restrictions are enforced
        by the API. This page does not accept organization roles or tenant identifiers
        from the browser.
      </p>
    </main>
  );
}
