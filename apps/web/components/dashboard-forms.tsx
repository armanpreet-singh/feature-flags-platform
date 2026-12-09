"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";

import {
  acceptApprovalDelegationAction,
  archiveFlagAction,
  cancelApprovalRequestAction,
  createApprovalDelegationAction,
  declineApprovalDelegationAction,
  createFlagAction,
  createProjectAction,
  requestFlagEnvironmentConfigurationAction,
  revokeApprovalDelegationAction,
  updateApprovalPolicyAction,
  updateFlagAction,
  type DashboardActionState,
} from "@/app/dashboard/actions";
import { slugifyProjectName } from "@/lib/feature-dashboard-input.mjs";
import { getDashboardActionPresentation } from "@/lib/feature-dashboard-mutations.mjs";
import {
  FeatureFlagArchiveFormView,
  FeatureFlagEditFormView,
} from "@/components/dashboard-flag-forms-view.mjs";

const initialActionState: DashboardActionState = {
  status: "idle",
  message: "",
};

export function ProjectCreateForm() {
  const [state, formAction, pending] = useActionState(
    createProjectAction,
    initialActionState,
  );
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);

  return (
    <section className="dashboard-create" aria-labelledby="project-create-title">
      <h3 id="project-create-title">Create a project</h3>
      <p>Projects keep feature flags and environments grouped together.</p>

      <form action={formAction} className="dashboard-form">
        <label className="dashboard-field">
          <span>Project name</span>
          <input
            autoComplete="off"
            maxLength={120}
            name="name"
            onChange={(event) => {
              const nextName = event.currentTarget.value;
              setName(nextName);
              if (!slugEdited) setSlug(slugifyProjectName(nextName));
            }}
            placeholder="e.g. Web checkout"
            required
            value={name}
          />
        </label>

        <label className="dashboard-field">
          <span>Project slug</span>
          <input
            autoCapitalize="none"
            autoComplete="off"
            maxLength={63}
            name="slug"
            onChange={(event) => {
              setSlugEdited(true);
              setSlug(event.currentTarget.value);
            }}
            pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
            placeholder="web-checkout"
            required
            value={slug}
          />
          <small>Lowercase letters, numbers and single hyphens.</small>
        </label>

        {state.status !== "idle" ? (
          <p
            className={state.status === "error" ? "auth-error" : "auth-notice"}
            role={state.status === "error" ? "alert" : "status"}
          >
            {state.message}
            {state.status === "success" && state.resourceId ? (
              <>
                {" "}
                <Link href={`/dashboard?projectId=${encodeURIComponent(state.resourceId)}`}>
                  Open project
                </Link>
              </>
            ) : null}
          </p>
        ) : null}

        <button className="dashboard-submit" disabled={pending} type="submit">
          {pending ? "Creating project…" : "Create project"}
        </button>
      </form>
    </section>
  );
}

export function FeatureFlagCreateForm({
  projectId,
}: {
  projectId: string;
}) {
  const action = createFlagAction.bind(null, projectId);
  const [state, formAction, pending] = useActionState(
    action,
    initialActionState,
  );

  return (
    <section className="dashboard-create" aria-labelledby="flag-create-title">
      <h3 id="flag-create-title">Create a feature flag</h3>
      <p>New flags are created disabled for each active environment.</p>

      <form action={formAction} className="dashboard-form">
        <label className="dashboard-field">
          <span>Flag key</span>
          <input
            autoCapitalize="none"
            autoComplete="off"
            maxLength={63}
            name="key"
            pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
            placeholder="e.g. new-checkout"
            required
          />
          <small>Unique within this project. Use lowercase letters, numbers and hyphens.</small>
        </label>

        <label className="dashboard-field">
          <span>Display name</span>
          <input
            autoComplete="off"
            maxLength={120}
            name="name"
            placeholder="e.g. New checkout experience"
            required
          />
        </label>

        <label className="dashboard-field">
          <span>Description <span className="dashboard-optional">(optional)</span></span>
          <textarea
            maxLength={2_000}
            name="description"
            placeholder="What does this flag control?"
            rows={3}
          />
        </label>

        {state.status !== "idle" ? (
          <p
            className={state.status === "error" ? "auth-error" : "auth-notice"}
            role={state.status === "error" ? "alert" : "status"}
          >
            {state.message}
          </p>
        ) : null}

        <button className="dashboard-submit" disabled={pending} type="submit">
          {pending ? "Creating flag…" : "Create flag"}
        </button>
      </form>
    </section>
  );
}

export function FeatureFlagEditForm({
  projectId,
  flag,
}: {
  projectId: string;
  flag: { id: string; name: string; description: string | null };
}) {
  const action = (
    previousState: DashboardActionState,
    formData: FormData,
  ) => updateFlagAction(projectId, flag.id, previousState, formData);
  const [state, formAction, pending] = useActionState(
    action,
    initialActionState,
  );
  const presentation = getDashboardActionPresentation(state, pending, {
    pending: "Saving details…",
    ready: "Save details",
  });

  return (
    <FeatureFlagEditFormView
      flag={flag}
      formAction={formAction}
      presentation={presentation}
    />
  );
}

export function FeatureFlagArchiveForm({
  projectId,
  flagId,
  flagKey,
}: {
  projectId: string;
  flagId: string;
  flagKey: string;
}) {
  const action = (
    previousState: DashboardActionState,
    formData: FormData,
  ) => archiveFlagAction(projectId, flagId, previousState, formData);
  const [state, formAction, pending] = useActionState(
    action,
    initialActionState,
  );
  const [confirming, setConfirming] = useState(false);
  const presentation = getDashboardActionPresentation(state, pending, {
    pending: "Archiving…",
    ready: "Archive flag",
  });

  return (
    <FeatureFlagArchiveFormView
      confirming={confirming}
      flagKey={flagKey}
      formAction={formAction}
      onCancelConfirmation={() => setConfirming(false)}
      onRequestConfirmation={() => setConfirming(true)}
      presentation={presentation}
    />
  );
}

export function FeatureFlagEnvironmentRequestForm({
  projectId,
  flagId,
  environmentId,
  flagKey,
  environmentName,
  enabled,
}: {
  projectId: string;
  flagId: string;
  environmentId: string;
  flagKey: string;
  environmentName: string;
  enabled: boolean;
}) {
  const action = (
    previousState: DashboardActionState,
    formData: FormData,
  ) => requestFlagEnvironmentConfigurationAction(
    projectId,
    flagId,
    environmentId,
    previousState,
    formData,
  );
  const [state, formAction, pending] = useActionState(
    action,
    initialActionState,
  );

  return (
    <form action={formAction} className="dashboard-config-request">
      <input name="enabled" type="hidden" value={enabled ? "false" : "true"} />
      {state.status !== "idle" ? (
        <p
          className={state.status === "error" ? "auth-error" : "auth-notice"}
          role={state.status === "error" ? "alert" : "status"}
        >
          {state.message}
        </p>
      ) : null}
      <button
        aria-label={`Request ${enabled ? "disable" : "enable"} for ${flagKey} in ${environmentName}`}
        className="dashboard-secondary-submit"
        disabled={pending}
        type="submit"
      >
        {pending
          ? "Submitting…"
          : enabled ? "Request disable" : "Request enable"}
      </button>
    </form>
  );
}


export function ApprovalCancellationForm({
  approvalRequestId,
}: {
  approvalRequestId: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  if (!confirming) {
    return (
      <button
        className="dashboard-danger-submit"
        data-hydrated={hydrated ? "true" : "false"}
        onClick={() => setConfirming(true)}
        type="button"
      >
        Cancel request
      </button>
    );
  }

  return (
    <form action={cancelApprovalRequestAction} className="dashboard-approval-cancel-confirmation">
      <input name="approvalRequestId" type="hidden" value={approvalRequestId} />
      <p role="status">
        Cancel this pending request? Existing votes remain in its history and the
        active flag configuration will not change.
      </p>
      <div className="dashboard-approval-cancel-confirmation-actions">
        <button
          className="dashboard-secondary-submit"
          onClick={() => setConfirming(false)}
          type="button"
        >
          Keep request
        </button>
        <button className="dashboard-danger-submit" type="submit">
          Confirm cancellation
        </button>
      </div>
    </form>
  );
}

export function ApprovalPolicyForm({
  requiredApprovals,
  requestExpiryDays,
  approvalDelegationEnabled,
}: {
  requiredApprovals: number;
  requestExpiryDays: number;
  approvalDelegationEnabled: boolean;
}) {
  const [selectedApprovals, setSelectedApprovals] = useState(
    String(requiredApprovals),
  );
  const [selectedExpiryDays, setSelectedExpiryDays] = useState(
    String(requestExpiryDays),
  );
  const [selectedDelegationEnabled, setSelectedDelegationEnabled] = useState(
    String(approvalDelegationEnabled),
  );
  const [state, formAction, pending] = useActionState(
    updateApprovalPolicyAction,
    initialActionState,
  );
  // Keep this false through server render/initial hydration; browser tests wait
  // until React's controlled field values have been synchronized by the effect.
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setSelectedApprovals(String(requiredApprovals));
    setSelectedExpiryDays(String(requestExpiryDays));
    setSelectedDelegationEnabled(String(approvalDelegationEnabled));
    setHydrated(true);
  }, [requiredApprovals, requestExpiryDays, approvalDelegationEnabled]);

  return (
    <form
      action={formAction}
      className="dashboard-approval-policy-form"
      data-delegation-enabled={selectedDelegationEnabled}
      data-expiry-days={selectedExpiryDays}
      data-hydrated={hydrated ? "true" : "false"}
      data-required-approvals={selectedApprovals}
    >
      <input
        name="approvalDelegationEnabled"
        type="hidden"
        value={selectedDelegationEnabled}
      />
      <label className="dashboard-field">
        <span>Required independent approvals</span>
        <select
          name="requiredApprovals"
          onChange={(event) => setSelectedApprovals(event.currentTarget.value)}
          value={selectedApprovals}
        >
          {[1, 2, 3, 4, 5].map((count) => (
            <option key={count} value={count}>
              {count} {count === 1 ? "approval" : "approvals"}
            </option>
          ))}
        </select>
        <small>
          The requester cannot approve their own change. The API verifies there
          are enough other eligible owners/admins before saving.
        </small>
      </label>

      <label className="dashboard-field">
        <span>New request expiry window (days)</span>
        <input
          inputMode="numeric"
          max={30}
          min={1}
          name="requestExpiryDays"
          required
          onChange={(event) => setSelectedExpiryDays(event.currentTarget.value)}
          step={1}
          type="number"
          value={selectedExpiryDays}
        />
        <small>
          Enter a whole number from 1 to 30. The saved window applies only to
          new requests; pending requests keep their existing deadline.
        </small>
      </label>

      <label className="dashboard-approval-delegation-toggle">
        <span>
          <strong>Allow approval delegation</strong>
          <small>
            Organization owners can enable temporary, accepted grants for future
            approval requests. Existing requests keep their original voter snapshots.
          </small>
        </span>
        <input
          aria-label="Allow approval delegation"
          checked={selectedDelegationEnabled === "true"}
          onChange={(event) =>
            setSelectedDelegationEnabled(String(event.currentTarget.checked))
          }
          type="checkbox"
        />
      </label>

      {state.status !== "idle" ? (
        <p
          className={state.status === "error" ? "auth-error" : "auth-notice"}
          role={state.status === "error" ? "alert" : "status"}
        >
          {state.message}
        </p>
      ) : null}

      <p className="dashboard-help">
        Only an organization owner can change this policy. New requests capture
        both values; existing requests keep their original quorum and expiry deadline.
      </p>

      <button className="dashboard-secondary-submit" disabled={pending} type="submit">
        {pending ? "Saving policy…" : "Save approval policy"}
      </button>
    </form>
  );
}


export interface ApprovalDelegationDashboardItem {
  id: string;
  directionLabel: string;
  summary: string;
  status: "pending" | "active" | "declined" | "revoked" | "expired";
  durationDays: number;
  createdAt: string;
  expiresAt: string;
  acceptedAt: string | null;
  canAccept: boolean;
  canDecline: boolean;
  canRevoke: boolean;
}

function formatDelegationDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }) + " UTC";
}

function ApprovalDelegationCard({
  delegation,
}: {
  delegation: ApprovalDelegationDashboardItem;
}) {
  const [acceptState, acceptFormAction, acceptPending] = useActionState(
    acceptApprovalDelegationAction,
    initialActionState,
  );
  const [declineState, declineFormAction, declinePending] = useActionState(
    declineApprovalDelegationAction,
    initialActionState,
  );
  const [revokeState, revokeFormAction, revokePending] = useActionState(
    revokeApprovalDelegationAction,
    initialActionState,
  );
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  return (
    <article className="dashboard-approval-delegation-card">
      <div className="dashboard-approval-delegation-heading">
        <div>
          <p className="eyebrow">{delegation.directionLabel}</p>
          <h3>{delegation.summary}</h3>
        </div>
        <span className={
          delegation.status === "active"
            ? "dashboard-state dashboard-state-enabled"
            : delegation.status === "pending"
              ? "dashboard-state dashboard-approval-state-pending"
              : "dashboard-state"
        }>
          {delegation.status === "pending"
            ? "Pending acceptance"
            : delegation.status.charAt(0).toUpperCase() + delegation.status.slice(1)}
        </span>
      </div>

      <dl className="dashboard-approval-delegation-details">
        <div>
          <dt>Duration</dt>
          <dd>{delegation.durationDays} days</dd>
        </div>
        <div>
          <dt>Created</dt>
          <dd>{formatDelegationDate(delegation.createdAt)}</dd>
        </div>
        <div>
          <dt>Expires</dt>
          <dd>{formatDelegationDate(delegation.expiresAt)}</dd>
        </div>
        {delegation.acceptedAt ? (
          <div>
            <dt>Accepted</dt>
            <dd>{formatDelegationDate(delegation.acceptedAt)}</dd>
          </div>
        ) : null}
      </dl>

      {delegation.canAccept || delegation.canDecline || delegation.canRevoke ? (
        <div className="dashboard-approval-delegation-actions">
          {delegation.canAccept ? (
            <form action={acceptFormAction}>
              <input name="delegationId" type="hidden" value={delegation.id} />
              <button className="dashboard-submit" disabled={acceptPending} type="submit">
                {acceptPending ? "Accepting…" : "Accept"}
              </button>
            </form>
          ) : null}
          {delegation.canDecline ? (
            <form action={declineFormAction}>
              <input name="delegationId" type="hidden" value={delegation.id} />
              <button className="dashboard-secondary-submit" disabled={declinePending} type="submit">
                {declinePending ? "Declining…" : "Decline"}
              </button>
            </form>
          ) : null}
          {delegation.canRevoke && !confirmRevoke ? (
            <button
              className="dashboard-danger-submit"
              onClick={() => setConfirmRevoke(true)}
              type="button"
            >
              Revoke
            </button>
          ) : null}
          {delegation.canRevoke && confirmRevoke ? (
            <form action={revokeFormAction} className="dashboard-approval-delegation-confirmation">
              <input name="delegationId" type="hidden" value={delegation.id} />
              <p>
                Revoke this grant? Any delegated vote that has not already been
                recorded will no longer be authorized.
              </p>
              <div>
                <button
                  className="dashboard-secondary-submit"
                  onClick={() => setConfirmRevoke(false)}
                  type="button"
                >
                  Keep delegation
                </button>
                <button className="dashboard-danger-submit" disabled={revokePending} type="submit">
                  {revokePending ? "Revoking…" : "Confirm revocation"}
                </button>
              </div>
            </form>
          ) : null}
        </div>
      ) : null}

      {acceptState.status !== "idle" ? (
        <p className={acceptState.status === "error" ? "auth-error" : "auth-notice"} role={acceptState.status === "error" ? "alert" : "status"}>
          {acceptState.message}
        </p>
      ) : null}
      {declineState.status !== "idle" ? (
        <p className={declineState.status === "error" ? "auth-error" : "auth-notice"} role={declineState.status === "error" ? "alert" : "status"}>
          {declineState.message}
        </p>
      ) : null}
      {revokeState.status !== "idle" ? (
        <p className={revokeState.status === "error" ? "auth-error" : "auth-notice"} role={revokeState.status === "error" ? "alert" : "status"}>
          {revokeState.message}
        </p>
      ) : null}
    </article>
  );
}

export function ApprovalDelegationManagement({
  delegations,
  canCreate,
  delegationEnabled,
  loadError,
}: {
  delegations: ApprovalDelegationDashboardItem[];
  canCreate: boolean;
  delegationEnabled: boolean | null;
  loadError: string | null;
}) {
  const [createState, createFormAction, createPending] = useActionState(
    createApprovalDelegationAction,
    initialActionState,
  );

  return (
    <section className="dashboard-panel dashboard-approval-delegations" aria-labelledby="approval-delegations-title">
      <div className="dashboard-panel-heading">
        <div>
          <p className="eyebrow">Organization controls</p>
          <h2 id="approval-delegations-title">Approval delegations</h2>
        </div>
        <span className="dashboard-count" title="Visible delegation records">
          {delegations.length}
        </span>
      </div>

      <p className="dashboard-approval-note">
        Delegations apply only to requests created while the grant is accepted and
        active. The delegate votes as themselves. Existing request voter snapshots
        are never rewritten by later grants.
      </p>

      {canCreate && delegationEnabled !== false ? (
        <div className="dashboard-approval-delegation-create">
          <h3>Create a delegation request</h3>
          <form action={createFormAction} className="dashboard-form">
            <label className="dashboard-field">
              <span>Existing organization member email</span>
              <input
                autoComplete="off"
                maxLength={254}
                name="delegateEmail"
                placeholder="member@example.com"
                required
                type="email"
              />
              <small>
                Enter the email address of another active member. This does not
                send an invitation or create a new organization membership.
              </small>
            </label>
            <label className="dashboard-field">
              <span>Delegation duration (days)</span>
              <input
                defaultValue="30"
                inputMode="numeric"
                max={30}
                min={1}
                name="durationDays"
                required
                step={1}
                type="number"
              />
              <small>Choose a whole number from 1 through 30. The recipient must accept.</small>
            </label>
            {createState.status !== "idle" ? (
              <p className={createState.status === "error" ? "auth-error" : "auth-notice"} role={createState.status === "error" ? "alert" : "status"}>
                {createState.message}
              </p>
            ) : null}
            <button className="dashboard-secondary-submit" disabled={createPending} type="submit">
              {createPending ? "Sending request…" : "Send delegation request"}
            </button>
          </form>
          {delegationEnabled === null ? (
            <p className="dashboard-help">
              An organization owner must enable delegation in the approval policy.
              The API checks this setting before saving a grant.
            </p>
          ) : null}
        </div>
      ) : null}

      {canCreate && delegationEnabled === false ? (
        <p className="dashboard-approval-note">
          Delegation is currently disabled. An organization owner can enable it
          in the approval policy above; existing grants and request snapshots are
          not rewritten by that setting.
        </p>
      ) : null}

      {!canCreate ? (
        <p className="dashboard-approval-note">
          Only organization owners and admins can create delegation requests.
          You can accept, decline or review grants addressed to you.
        </p>
      ) : null}

      {loadError ? <p className="auth-error" role="alert">{loadError}</p> : null}
      {!loadError && delegations.length === 0 ? (
        <p className="dashboard-analytics-empty">
          No approval delegations are available for this organization and account.
        </p>
      ) : null}
      {!loadError && delegations.length > 0 ? (
        <div className="dashboard-approval-delegation-list">
          {delegations.map((delegation) => (
            <ApprovalDelegationCard delegation={delegation} key={delegation.id} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
