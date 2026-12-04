import "server-only";

import { headers } from "next/headers";

import { auth } from "@/lib/auth";

export class FeatureApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "FeatureApiError";
    this.status = status;
  }
}

export interface ProjectSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  createdAt: string;
}

export interface FeatureFlagSummary {
  id: string;
  key: string;
  name: string;
  description: string | null;
  createdAt: string;
  environmentConfigs: Array<{
    id: string;
    enabled: boolean;
    environment: {
      id: string;
      key: string;
      name: string;
    };
  }>;
}

interface ActiveOrganizationContext {
  apiOrigin: string;
  organizationId: string;
  token: string;
}

function getFeatureApiOrigin(): string {
  const configuredUrl = process.env.FEATURE_FLAGS_API_URL;
  if (!configuredUrl) {
    throw new FeatureApiError(
      "The dashboard API is not configured. Set FEATURE_FLAGS_API_URL on the web service.",
      503,
    );
  }

  let url: URL;
  try {
    url = new URL(configuredUrl);
  } catch {
    throw new FeatureApiError(
      "The dashboard API URL is invalid. Check FEATURE_FLAGS_API_URL.",
      503,
    );
  }

  if (
    !["http:", "https:"].includes(url.protocol) ||
    !url.hostname ||
    url.username.length > 0 ||
    url.password.length > 0 ||
    (url.pathname !== "/" && url.pathname !== "") ||
    url.search.length > 0 ||
    url.hash.length > 0 ||
    (process.env.NODE_ENV === "production" && url.protocol !== "https:")
  ) {
    throw new FeatureApiError(
      "FEATURE_FLAGS_API_URL must be an HTTPS origin in production.",
      503,
    );
  }

  return url.origin;
}

async function getActiveOrganizationContext(): Promise<ActiveOrganizationContext> {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });

  if (!session) {
    throw new FeatureApiError("Sign in to access the feature dashboard.", 401);
  }

  const organizationId = session.session.activeOrganizationId;
  if (!organizationId) {
    throw new FeatureApiError(
      "Select an active organization before opening the feature dashboard.",
      409,
    );
  }

  let token: string;
  try {
    const tokenResult = await auth.api.getToken({ headers: requestHeaders });
    token = tokenResult.token;
  } catch {
    throw new FeatureApiError(
      "Your session could not be authorized with the feature API. Sign in again.",
      401,
    );
  }

  if (!token) {
    throw new FeatureApiError(
      "Your session could not be authorized with the feature API. Sign in again.",
      401,
    );
  }

  return {
    apiOrigin: getFeatureApiOrigin(),
    organizationId,
    token,
  };
}

async function requestActiveOrganizationApi<T>(
  path: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  body?: unknown,
): Promise<T> {
  const context = await getActiveOrganizationContext();
  const url = new URL(
    `/organizations/${encodeURIComponent(context.organizationId)}${path}`,
    context.apiOrigin,
  );

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${context.token}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      redirect: "error",
      cache: "no-store",
    });
  } catch {
    throw new FeatureApiError(
      "The feature API is unavailable. Check the API service and try again.",
      503,
    );
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof payload === "object" && payload !== null && "message" in payload
        ? (payload as { message?: unknown }).message
        : undefined;
    const safeMessage = Array.isArray(message)
      ? message.filter((item): item is string => typeof item === "string").join(" ")
      : typeof message === "string"
        ? message
        : null;

    throw new FeatureApiError(
      response.status >= 500
        ? "The feature API could not complete the request. Try again."
        : safeMessage || "The feature API rejected the request.",
      response.status,
    );
  }

  if (payload === null) {
    throw new FeatureApiError(
      "The feature API returned an invalid response.",
      502,
    );
  }

  return payload as T;
}

export function listProjectsForActiveOrganization(): Promise<ProjectSummary[]> {
  return requestActiveOrganizationApi<ProjectSummary[]>("/projects", "GET");
}

export function createProjectForActiveOrganization(input: {
  name: string;
  slug: string;
}): Promise<ProjectSummary> {
  return requestActiveOrganizationApi<ProjectSummary>("/projects", "POST", input);
}

export function listFlagsForProject(
  projectId: string,
): Promise<FeatureFlagSummary[]> {
  return requestActiveOrganizationApi<FeatureFlagSummary[]>(
    `/projects/${encodeURIComponent(projectId)}/flags`,
    "GET",
  );
}

export function createFlagForProject(
  projectId: string,
  input: { key: string; name: string; description: string | null },
): Promise<FeatureFlagSummary> {
  return requestActiveOrganizationApi<FeatureFlagSummary>(
    `/projects/${encodeURIComponent(projectId)}/flags`,
    "POST",
    input,
  );
}

export function updateFlagForProject(
  projectId: string,
  flagId: string,
  input: { name?: string; description?: string | null },
): Promise<FeatureFlagSummary> {
  return requestActiveOrganizationApi<FeatureFlagSummary>(
    `/projects/${encodeURIComponent(projectId)}/flags/${encodeURIComponent(flagId)}`,
    "PATCH",
    input,
  );
}

export function archiveFlagForProject(
  projectId: string,
  flagId: string,
): Promise<FeatureFlagSummary> {
  return requestActiveOrganizationApi<FeatureFlagSummary>(
    `/projects/${encodeURIComponent(projectId)}/flags/${encodeURIComponent(flagId)}`,
    "DELETE",
  );
}


export interface EnvironmentSummary {
  id: string;
  projectId: string;
  name: string;
  key: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AnalyticsCounts {
  evaluationCount: string;
  enabledEvaluationCount: string;
  disabledEvaluationCount: string;
  exposureCount: string;
}

export interface EnvironmentDailyStats {
  date: string;
  flagKey: string;
  evaluationCount: string;
  enabledEvaluationCount: string;
  disabledEvaluationCount: string;
  exposureCount: string;
}

export interface EnvironmentAnalyticsStats {
  environmentId: string;
  from: string;
  to: string;
  totals: AnalyticsCounts;
  daily: EnvironmentDailyStats[];
}

export function listEnvironmentsForProject(
  projectId: string,
): Promise<EnvironmentSummary[]> {
  return requestActiveOrganizationApi<EnvironmentSummary[]>(
    `/projects/${encodeURIComponent(projectId)}/environments`,
    "GET",
  );
}

export function getDailyStatsForEnvironment(
  projectId: string,
  environmentId: string,
  filters: { from: string; to: string; flagKey?: string },
): Promise<EnvironmentAnalyticsStats> {
  const query = new URLSearchParams({
    from: filters.from,
    to: filters.to,
  });
  if (filters.flagKey !== undefined) query.set("flagKey", filters.flagKey);

  return requestActiveOrganizationApi<EnvironmentAnalyticsStats>(
    `/projects/${encodeURIComponent(projectId)}/environments/${encodeURIComponent(environmentId)}/analytics/stats?${query.toString()}`,
    "GET",
  );
}
