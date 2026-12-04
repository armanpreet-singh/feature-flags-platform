import { parseFeatureFlagUpdateInput } from "./feature-dashboard-input.mjs";

const dashboardPath = "/dashboard";

function failure(message) {
  return { status: "error", message };
}

export function mapFeatureFlagMutationError(error, FeatureApiError, operation) {
  if (error instanceof FeatureApiError && error.status === 403) {
    return operation === "archive"
      ? "Only organization owners and admins can archive feature flags."
      : "Only organization owners and admins can update feature flag details.";
  }

  if (error instanceof FeatureApiError) return error.message;

  return operation === "archive"
    ? "The feature flag could not be archived. Try again."
    : "The feature flag details could not be updated. Try again.";
}

export async function performUpdateFlagMutation({
  projectId,
  flagId,
  formData,
  updateFlag,
  FeatureApiError,
  revalidate,
}) {
  const parsed = parseFeatureFlagUpdateInput({
    name: formData.get("name"),
    description: formData.get("description"),
  });

  if (!parsed.success) return failure(parsed.message);

  try {
    await updateFlag(projectId, flagId, parsed.data);
    revalidate(dashboardPath);
    return {
      status: "success",
      message: "Feature flag details updated.",
      resourceId: flagId,
    };
  } catch (error) {
    return failure(mapFeatureFlagMutationError(error, FeatureApiError, "update"));
  }
}

export async function performArchiveFlagMutation({
  projectId,
  flagId,
  archiveFlag,
  FeatureApiError,
  revalidate,
}) {
  try {
    await archiveFlag(projectId, flagId);
    revalidate(dashboardPath);
    return {
      status: "success",
      message: "Feature flag archived.",
      resourceId: flagId,
    };
  } catch (error) {
    return failure(mapFeatureFlagMutationError(error, FeatureApiError, "archive"));
  }
}

export function getFlagArchiveConfirmationMessage(flagKey) {
  return `Archive "${flagKey}"? The flag will stop appearing in active lists. Its key remains reserved and its configuration history is retained.`;
}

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
