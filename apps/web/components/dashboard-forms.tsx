"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import {
  archiveFlagAction,
  createFlagAction,
  createProjectAction,
  updateFlagAction,
  type DashboardActionState,
} from "@/app/dashboard/actions";
import { slugifyProjectName } from "@/lib/feature-dashboard-input.mjs";
import {
  getDashboardActionPresentation,
  getFlagArchiveConfirmationMessage,
} from "@/lib/feature-dashboard-mutations.mjs";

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
  const action = updateFlagAction.bind(null, projectId, flag.id);
  const [state, formAction, pending] = useActionState(
    action,
    initialActionState,
  );
  const presentation = getDashboardActionPresentation(state, pending, {
    pending: "Saving details…",
    ready: "Save details",
  });

  return (
    <details className="dashboard-flag-edit">
      <summary>Edit details</summary>
      <form action={formAction} className="dashboard-form">
        <label className="dashboard-field">
          <span>Display name</span>
          <input
            autoComplete="off"
            defaultValue={flag.name}
            maxLength={120}
            name="name"
            required
          />
        </label>

        <label className="dashboard-field">
          <span>Description <span className="dashboard-optional">(optional)</span></span>
          <textarea
            defaultValue={flag.description ?? ""}
            maxLength={2_000}
            name="description"
            rows={3}
          />
        </label>

        <small className="dashboard-help">
          The flag key is immutable after creation.
        </small>

        {presentation.feedback ? (
          <p className={presentation.feedback.className} role={presentation.feedback.role}>
            {presentation.feedback.message}
          </p>
        ) : null}

        <button
          className="dashboard-submit"
          disabled={presentation.buttonDisabled}
          type="submit"
        >
          {presentation.buttonLabel}
        </button>
      </form>
    </details>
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
  const action = archiveFlagAction.bind(null, projectId, flagId);
  const [state, formAction, pending] = useActionState(
    action,
    initialActionState,
  );
  const presentation = getDashboardActionPresentation(state, pending, {
    pending: "Archiving…",
    ready: "Archive flag",
  });

  return (
    <form
      action={formAction}
      className="dashboard-archive-form"
      onSubmit={(event) => {
        if (
          !window.confirm(
            getFlagArchiveConfirmationMessage(flagKey),
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      <button
        className="dashboard-danger-submit"
        disabled={presentation.buttonDisabled}
        type="submit"
      >
        {presentation.buttonLabel}
      </button>
      {presentation.feedback ? (
        <p className={presentation.feedback.className} role={presentation.feedback.role}>
          {presentation.feedback.message}
        </p>
      ) : null}
    </form>
  );
}
