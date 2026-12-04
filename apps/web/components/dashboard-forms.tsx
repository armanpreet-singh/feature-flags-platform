"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";

import {
  archiveFlagAction,
  cancelApprovalRequestAction,
  createFlagAction,
  createProjectAction,
  requestFlagEnvironmentConfigurationAction,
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

  if (!confirming) {
    return (
      <button
        className="dashboard-danger-submit"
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
}: {
  requiredApprovals: number;
  requestExpiryDays: number;
}) {
  const [selectedApprovals, setSelectedApprovals] = useState(
    String(requiredApprovals),
  );
  const [selectedExpiryDays, setSelectedExpiryDays] = useState(
    String(requestExpiryDays),
  );
  const [state, formAction, pending] = useActionState(
    updateApprovalPolicyAction,
    initialActionState,
  );

  useEffect(() => {
    setSelectedApprovals(String(requiredApprovals));
    setSelectedExpiryDays(String(requestExpiryDays));
  }, [requiredApprovals, requestExpiryDays]);

  return (
    <form action={formAction} className="dashboard-approval-policy-form">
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
