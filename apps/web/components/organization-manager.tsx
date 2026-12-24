"use client";

import { useEffect, useReducer, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { authClient } from "@/lib/auth-client";
import { slugifyOrganizationName } from "@/lib/organization-input.mjs";
import { organizationSelectionReducer } from "@/lib/organization-selection-state.mjs";

interface OrganizationSummary {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
}

interface OrganizationManagerProps {
  readonly organizations: readonly OrganizationSummary[];
  readonly activeOrganizationId: string | null;
}

interface ApiMessage {
  readonly message?: string;
  readonly id?: string;
}

export function OrganizationManager({
  organizations,
  activeOrganizationId,
}: OrganizationManagerProps) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [selectionState, dispatchOrganizationSelection] = useReducer(
    organizationSelectionReducer,
    { selectedOrganizationId: activeOrganizationId },
  );
  // Reconcile local selection whenever the server reports a new active tenant.
  useEffect(() => {
    dispatchOrganizationSelection({
      type: "server-organization-changed",
      organizationId: activeOrganizationId,
    });
  }, [activeOrganizationId]);
  const selectedOrganizationId = selectionState.selectedOrganizationId;
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [pending, setPending] = useState(false);
  const [pendingOrganizationId, setPendingOrganizationId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function selectOrganization(organizationId: string) {
    setError(null);
    setNotice(null);
    setPendingOrganizationId(organizationId);

    try {
      const result = await authClient.organization.setActive({ organizationId });
      dispatchOrganizationSelection({
        type: "activation-completed",
        organizationId,
        succeeded: !result.error,
      });
      if (result.error) {
        setError("We could not switch organizations. Refresh and try again.");
        return;
      }

      setNotice("Active organization updated.");
      router.refresh();
    } catch {
      setError("We could not switch organizations. Refresh and try again.");
    } finally {
      setPendingOrganizationId(null);
    }
  }

  async function createOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setPending(true);

    try {
      const response = await fetch("/api/organizations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, slug }),
      });
      const payload = (await response.json().catch(() => ({}))) as ApiMessage;

      if (!response.ok || !payload.id) {
        setError(payload.message ?? "We could not create this organization.");
        return;
      }

      const activeResult = await authClient.organization.setActive({
        organizationId: payload.id,
      });
      dispatchOrganizationSelection({
        type: "activation-completed",
        organizationId: payload.id,
        succeeded: !activeResult.error,
      });
      setName("");
      setSlug("");
      setSlugEdited(false);
      router.refresh();

      if (activeResult.error) {
        setNotice(
          "Organization created. Select it from the list to make it active.",
        );
      } else {
        setNotice("Organization created. You are its owner.");
      }
    } catch {
      setError("We could not create this organization. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="organization-manager">
      <section className="organization-list" aria-labelledby="organization-list-title">
        <div className="organization-section-heading">
          <h2 id="organization-list-title">Organizations you belong to</h2>
          <span>{organizations.length}</span>
        </div>

        {organizations.length === 0 ? (
          <p className="organization-empty">
            You have not joined an organization yet. Create one below to get started.
          </p>
        ) : (
          <ul>
            {organizations.map((organization) => {
              const active = organization.id === selectedOrganizationId;
              return (
                <li className="organization-card" key={organization.id}>
                  <div className="organization-card-copy">
                    <h3>{organization.name}</h3>
                    <p>{organization.slug}</p>
                  </div>
                  {active ? (
                    <span className="organization-active" aria-current="true">
                      Active
                    </span>
                  ) : (
                    <button
                      className="organization-switch"
                      disabled={pendingOrganizationId !== null}
                      onClick={() => void selectOrganization(organization.id)}
                      type="button"
                    >
                      {pendingOrganizationId === organization.id
                        ? "Switching…"
                        : "Use organization"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="organization-create" aria-labelledby="organization-create-title">
        <h2 id="organization-create-title">Create an organization</h2>
        <p className="organization-help">
          You will be assigned the owner role automatically.
        </p>

        <form className="auth-form" onSubmit={createOrganization}>
          <label className="auth-field">
            <span>Organization name</span>
            <input
              autoComplete="organization"
              maxLength={100}
              minLength={2}
              onChange={(event) => {
                const nextName = event.currentTarget.value;
                setName(nextName);
                if (!slugEdited) {
                  setSlug(slugifyOrganizationName(nextName));
                }
              }}
              required
              value={name}
            />
          </label>

          <label className="auth-field">
            <span>Organization slug</span>
            <input
              autoCapitalize="none"
              autoComplete="off"
              maxLength={50}
              minLength={3}
              onChange={(event) => {
                setSlugEdited(true);
                setSlug(event.currentTarget.value);
              }}
              pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
              required
              value={slug}
            />
            <small>Lowercase letters and numbers separated by single hyphens.</small>
          </label>

          {error ? (
            <p className="auth-error" role="alert">{error}</p>
          ) : null}
          {notice ? (
            <p className="auth-notice" role="status">{notice}</p>
          ) : null}

          <button className="auth-submit" disabled={pending} type="submit">
            {pending ? "Creating…" : "Create organization"}
          </button>
        </form>
      </section>
    </div>
  );
}
