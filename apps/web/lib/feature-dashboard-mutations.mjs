import { parseFeatureFlagUpdateInput } from "./feature-dashboard-input.mjs";

const dashboardPath = "/dashboard";

/**
 * @typedef {{status: "error"; message: string} |
 *   {status: "success"; message: string; resourceId: string}} FlagMutationResult
 * @typedef {new (...args: any[]) => Error & {status?: number}} FeatureApiErrorConstructor
 */

/** @param {string} message */
function failure(message) {
  return { status: "error", message };
}

/**
 * @param {unknown} error
 * @param {FeatureApiErrorConstructor} FeatureApiError
 * @param {"update" | "archive"} operation
 * @returns {string}
 */
export function mapFeatureFlagMutationError(error, FeatureApiError, operation) {
  if (error instanceof FeatureApiError && error.status === 403) {
    return operation === "archive"
      ? "Only organization owners and admins can archive feature flags."
      : "Only organization owners and admins can update feature flag details.";
  }

  if (
    error instanceof FeatureApiError &&
    [404, 409, 422].includes(error.status)
  ) {
    return error.message;
  }

  return operation === "archive"
    ? "The feature flag could not be archived. Try again."
    : "The feature flag details could not be updated. Try again.";
}

/**
 * @param {{
 *   projectId: string;
 *   flagId: string;
 *   formData: FormData;
 *   updateFlag: (projectId: string, flagId: string, input: {name?: string; description?: string | null}) => Promise<unknown>;
 *   FeatureApiError: FeatureApiErrorConstructor;
 *   revalidate: (path: string) => void;
 * }} dependencies
 * @returns {Promise<FlagMutationResult>}
 */
export async function performUpdateFlagMutation({
  projectId,
  flagId,
  formData,
  updateFlag,
  FeatureApiError,
  revalidate,
}) {
  /** @type {Record<string, unknown>} */
  const input = {};
  if (formData.has("name")) input.name = formData.get("name");
  if (formData.has("description")) input.description = formData.get("description");

  const parsed = parseFeatureFlagUpdateInput(input);
  if (!parsed.success) return failure(parsed.message);

  try {
    await updateFlag(projectId, flagId, parsed.data);
  } catch (error) {
    return failure(mapFeatureFlagMutationError(error, FeatureApiError, "update"));
  }

  // A cache refresh is best-effort after the API write; it must not turn a
  // completed mutation into an error state that invites the user to retry.
  try {
    revalidate(dashboardPath);
  } catch (error) {
    console.error("Dashboard revalidation failed after a successful flag update.", error);
  }
  return {
    status: "success",
    message: "Feature flag details updated.",
    resourceId: flagId,
  };
}

/**
 * @param {{
 *   projectId: string;
 *   flagId: string;
 *   archiveFlag: (projectId: string, flagId: string) => Promise<unknown>;
 *   FeatureApiError: FeatureApiErrorConstructor;
 *   revalidate: (path: string) => void;
 * }} dependencies
 * @returns {Promise<FlagMutationResult>}
 */
export async function performArchiveFlagMutation({
  projectId,
  flagId,
  archiveFlag,
  FeatureApiError,
  revalidate,
}) {
  try {
    await archiveFlag(projectId, flagId);
  } catch (error) {
    return failure(mapFeatureFlagMutationError(error, FeatureApiError, "archive"));
  }

  // Do not convert a successful DELETE into a mutation error if refresh fails.
  try {
    revalidate(dashboardPath);
  } catch (error) {
    console.error("Dashboard revalidation failed after a successful flag archive.", error);
  }
  return {
    status: "success",
    message: "Feature flag archived.",
    resourceId: flagId,
  };
}

/** @param {string} projectId */
export function getFlagArchiveRedirectUrl(projectId) {
  return `/dashboard?projectId=${encodeURIComponent(projectId)}&notice=flag-archived`;
}

/** @param {string} flagKey */
export function getFlagArchiveConfirmationMessage(flagKey) {
  return `Archive "${flagKey}"? It will disappear from active lists. The key remains reserved and its configuration history is retained.`;
}

/**
 * @param {{status: "idle" | "success" | "error"; message: string}} state
 * @param {boolean} pending
 * @param {{pending: string; ready: string}} labels
 */
export function getDashboardActionPresentation(state, pending, labels) {
  return {
    buttonDisabled: pending,
    buttonLabel: pending ? labels.pending : labels.ready,
    feedback: state.status === "idle"
      ? null
      : {
          message: state.message,
          role: state.status === "error" ? "alert" : "status",
          className: state.status === "error" ? "auth-error" : "auth-notice",
        },
  };
}
