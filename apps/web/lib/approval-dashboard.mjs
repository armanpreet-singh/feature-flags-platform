const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const APPROVAL_STATUSES = new Set(["pending", "approved", "rejected", "cancelled", "expired"]);

/**
 * @typedef {{ success: true; status: "pending" | "approved" | "rejected" | "cancelled" | "expired" | "all";
 *   filters: { status?: "pending" | "approved" | "rejected" | "cancelled" | "expired"; cursor?: string; limit: number } } |
 *   { success: false; message: string }} ApprovalFiltersResult
 */

/**
 * Parse the approval inbox query. A page is deliberately bounded to 50 rows.
 * @param {{status?: unknown; cursor?: unknown}} value
 * @returns {ApprovalFiltersResult}
 */
export function parseApprovalFilters(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { success: false, message: "Choose a valid approval filter." };
  }

  const status = value.status === undefined ? "pending" : value.status;
  if (
    typeof status !== "string" ||
    (status !== "all" && !APPROVAL_STATUSES.has(status))
  ) {
    return { success: false, message: "Choose a valid approval status." };
  }

  const cursor = value.cursor;
  if (cursor !== undefined && (typeof cursor !== "string" || !UUID_PATTERN.test(cursor))) {
    return { success: false, message: "The approval page cursor is invalid." };
  }

  return {
    success: true,
    status,
    filters: {
      ...(status === "all" ? {} : { status }),
      ...(cursor === undefined ? {} : { cursor }),
      limit: 50,
    },
  };
}

/**
 * Describe expiry metadata without exposing request actors or proposal contents.
 * @param {unknown} status
 */
export function getApprovalExpiryPresentation(status) {
  const pending = status === "pending";
  const expired = status === "expired";
  return {
    deadlineLabel: pending ? "Expires" : "Expiry deadline",
    expiredLabel: expired ? "Expired" : null,
    expiredNotice: expired
      ? "This request expired before a decision. Its proposed configuration was not applied; recorded votes and the original quorum remain in its history."
      : null,
  };
}

/**
 * Return only safe, display-oriented fields from an approval configuration.
 * Never return targeting predicates, attribute values or segment definitions.
 * @param {unknown} value
 */
export function summarizeApprovalConfiguration(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {
      enabledLabel: "Configuration unavailable",
      rolloutLabel: "Rollout unavailable",
      targetingLabel: "Targeting configuration unavailable",
    };
  }

  const record = /** @type {Record<string, unknown>} */ (value);
  const targeting =
    typeof record.targeting === "object" &&
    record.targeting !== null &&
    !Array.isArray(record.targeting)
      ? /** @type {Record<string, unknown>} */ (record.targeting)
      : {};
  const ruleCount = Array.isArray(targeting.rules) ? targeting.rules.length : 0;
  const segmentCount = Array.isArray(targeting.segments) ? targeting.segments.length : 0;

  return {
    enabledLabel:
      typeof record.enabled === "boolean"
        ? record.enabled ? "Enabled" : "Disabled"
        : "Enabled state unavailable",
    rolloutLabel:
      typeof record.rolloutPercentage === "number" &&
      Number.isInteger(record.rolloutPercentage) &&
      record.rolloutPercentage >= 0 &&
      record.rolloutPercentage <= 100
        ? record.rolloutPercentage + "% rollout"
        : "Rollout unavailable",
    targetingLabel: ruleCount + " targeting rules · " + segmentCount + " segments",
  };
}

/**
 * Cancellation is presented only to the original requester while the request is pending.
 * The API independently enforces the same rule and the tenant permission.
 * @param {{status?: unknown; requestedBy?: unknown}} request
 * @param {string} currentSubject
 */
export function canRequesterCancelApprovalRequest(request, currentSubject) {
  return (
    typeof request === "object" &&
    request !== null &&
    request.status === "pending" &&
    typeof request.requestedBy === "string" &&
    request.requestedBy === currentSubject
  );
}

/** @param {string} requestedBy @param {string} currentSubject */
export function getApprovalRequesterLabel(requestedBy, currentSubject) {
  return requestedBy === currentSubject ? "You" : "Another organization member";
}

/**
 * @param {unknown} error
 * @param {new (...args: any[]) => Error & {status?: number}} FeatureApiError
 * @param {"request" | "decision"} operation
 */
export function mapApprovalDashboardError(error, FeatureApiError, operation) {
  if (error instanceof FeatureApiError && error.status === 403) {
    return operation === "request"
      ? "Only organization owners and admins can request configuration changes."
      : "Only organization owners and admins can decide approval requests.";
  }

  if (
    error instanceof FeatureApiError &&
    [400, 404, 409, 422].includes(error.status)
  ) {
    return error.message;
  }

  return operation === "request"
    ? "The configuration request could not be submitted. Try again."
    : "The approval decision could not be recorded. Try again.";
}

/**
 * Submit an approval proposal for one environment setting. This never writes
 * configuration directly; the API records a pending request for an independent vote.
 * @param {{
 *   projectId: string;
 *   flagId: string;
 *   environmentId: string;
 *   formData: FormData;
 *   requestConfiguration: (projectId: string, flagId: string, environmentId: string, input: {enabled: boolean}) => Promise<{id: string}>;
 *   FeatureApiError: new (...args: any[]) => Error & {status?: number};
 *   revalidate: (path: string) => void;
 * }} dependencies
 * @returns {Promise<{status: "error"; message: string} | {status: "success"; message: string; resourceId: string}>}
 */
export async function performFlagConfigurationProposal({
  projectId,
  flagId,
  environmentId,
  formData,
  requestConfiguration,
  FeatureApiError,
  revalidate,
}) {
  if (
    !UUID_PATTERN.test(projectId) ||
    !UUID_PATTERN.test(flagId) ||
    !UUID_PATTERN.test(environmentId)
  ) {
    return { status: "error", message: "The selected project, flag or environment is invalid." };
  }

  const enabledValue = formData.get("enabled");
  if (enabledValue !== "true" && enabledValue !== "false") {
    return { status: "error", message: "Choose whether the flag should be enabled or disabled." };
  }

  let request;
  try {
    request = await requestConfiguration(projectId, flagId, environmentId, {
      enabled: enabledValue === "true",
    });
  } catch (error) {
    return {
      status: "error",
      message: mapApprovalDashboardError(error, FeatureApiError, "request"),
    };
  }

  for (const path of ["/dashboard", "/dashboard/approvals"]) {
    try {
      revalidate(path);
    } catch (error) {
      console.error("Dashboard cache revalidation failed after an approval proposal.", error);
    }
  }

  return {
    status: "success",
    message: "Change request submitted. The current configuration stays active until approval is complete.",
    resourceId: request.id,
  };
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
export function isApprovalRequestId(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/**
 * Map cancellation failures to safe requester-facing dashboard copy.
 * @param {unknown} error
 * @param {new (...args: any[]) => Error & {status?: number}} FeatureApiError
 */
export function mapApprovalCancellationError(error, FeatureApiError) {
  if (error instanceof FeatureApiError && error.status === 403) {
    return "Only the original requester with permission to update flags can cancel this request.";
  }
  if (error instanceof FeatureApiError && error.status === 404) {
    return "The approval request is no longer available in this organization.";
  }
  if (error instanceof FeatureApiError && error.status === 409) {
    return "This request is no longer pending and cannot be cancelled.";
  }
  return "The approval request could not be cancelled. Try again.";
}

/**
 * Cancel a pending request through the requester-authorized API.
 * @param {{
 *   approvalRequestId: unknown;
 *   cancelRequest: (approvalRequestId: string) => Promise<unknown>;
 *   FeatureApiError: new (...args: any[]) => Error & {status?: number};
 *   revalidate: (path: string) => void;
 * }} dependencies
 * @returns {Promise<
 *   {status: "error"; code: "invalid" | "not-requester" | "not-found" | "conflict" | "unavailable"; message: string} |
 *   {status: "success"; message: string}
 * >}
 */
export async function performApprovalRequestCancellation({
  approvalRequestId,
  cancelRequest,
  FeatureApiError,
  revalidate,
}) {
  if (!isApprovalRequestId(approvalRequestId)) {
    return { status: "error", code: "invalid", message: "The approval request identifier is invalid." };
  }

  try {
    await cancelRequest(approvalRequestId);
  } catch (error) {
    /** @type {"not-requester" | "not-found" | "conflict" | "unavailable"} */
    const code =
      error instanceof FeatureApiError && error.status === 403 ? "not-requester" :
      error instanceof FeatureApiError && error.status === 404 ? "not-found" :
      error instanceof FeatureApiError && error.status === 409 ? "conflict" :
      "unavailable";
    return {
      status: "error",
      code,
      message: mapApprovalCancellationError(error, FeatureApiError),
    };
  }

  for (const path of ["/dashboard", "/dashboard/approvals"]) {
    try {
      revalidate(path);
    } catch (error) {
      console.error("Dashboard cache revalidation failed after approval cancellation.", error);
    }
  }

  return {
    status: "success",
    message: "Approval request cancelled. Its votes remain in the request history and the active configuration is unchanged.",
  };
}

/** @param {unknown} value */
export function getApprovalNotice(value) {
  if (value === "requested") return "Configuration change request submitted.";
  if (value === "decision-recorded") return "Your approval decision was recorded.";
  if (value === "request-cancelled") return "Your approval request was cancelled. Its history is available in the cancelled filter.";
  return null;
}

/** @param {unknown} value */
export function getApprovalErrorNotice(value) {
  if (value === "forbidden") return "Your organization role cannot perform that approval action.";
  if (value === "not-requester") return "Only the original requester with permission to update flags can cancel this request.";
  if (value === "not-found") return "The approval request is no longer available.";
  if (value === "conflict") return "The request is no longer pending or the requested action was already recorded.";
  if (value === "invalid") return "The approval request identifier is invalid.";
  if (value === "unavailable") return "The approval service is unavailable. Try again.";
  return null;
}

/**
 * Parse both bounded approval-policy settings from a dashboard form.
 * @param {unknown} requiredApprovalsValue
 * @param {unknown} requestExpiryDaysValue
 * @returns {{success: true; requiredApprovals: number; requestExpiryDays: number} | {success: false; message: string}}
 */
export function parseApprovalPolicyInput(requiredApprovalsValue, requestExpiryDaysValue) {
  if (
    typeof requiredApprovalsValue !== "string" ||
    !/^[1-5]$/.test(requiredApprovalsValue)
  ) {
    return {
      success: false,
      message: "Choose between one and five required approvals.",
    };
  }

  if (
    typeof requestExpiryDaysValue !== "string" ||
    !/^(?:[1-9]|[12][0-9]|30)$/.test(requestExpiryDaysValue)
  ) {
    return {
      success: false,
      message: "Choose an expiry window from one through thirty days.",
    };
  }

  return {
    success: true,
    requiredApprovals: Number(requiredApprovalsValue),
    requestExpiryDays: Number(requestExpiryDaysValue),
  };
}

/**
 * Map policy API failures without exposing transport or internal details.
 * @param {unknown} error
 * @param {new (...args: any[]) => Error & {status?: number}} FeatureApiError
 */
export function mapApprovalPolicyError(error, FeatureApiError) {
  if (error instanceof FeatureApiError && error.status === 403) {
    return "Only organization owners can change the approval policy.";
  }
  if (error instanceof FeatureApiError && error.status === 409) {
    return "There are not enough other eligible organization owners or admins for that quorum.";
  }
  if (error instanceof FeatureApiError && [400, 422].includes(error.status)) {
    return "Choose a quorum from one through five and an expiry window from one through thirty days.";
  }
  return "The approval policy could not be updated. Try again.";
}

/**
 * Update the owner-managed organization quorum and expiry window through the
 * existing policy API. The API audits the change and existing requests keep
 * their persisted quorum and deadline snapshots.
 * @param {{
 *   formData: FormData;
 *   updatePolicy: (input: {requiredApprovals: number; requestExpiryDays: number}) =>
 *     Promise<{requiredApprovals: number; requestExpiryDays: number}>;
 *   FeatureApiError: new (...args: any[]) => Error & {status?: number};
 *   revalidate: (path: string) => void;
 * }} dependencies
 * @returns {Promise<{status: "error"; message: string} | {status: "success"; message: string; resourceId: string}>}
 */
export async function performApprovalPolicyUpdate({
  formData,
  updatePolicy,
  FeatureApiError,
  revalidate,
}) {
  const parsed = parseApprovalPolicyInput(
    formData.get("requiredApprovals"),
    formData.get("requestExpiryDays"),
  );
  if (!parsed.success) {
    return { status: "error", message: parsed.message };
  }

  let policy;
  try {
    policy = await updatePolicy({
      requiredApprovals: parsed.requiredApprovals,
      requestExpiryDays: parsed.requestExpiryDays,
    });
  } catch (error) {
    return {
      status: "error",
      message: mapApprovalPolicyError(error, FeatureApiError),
    };
  }

  try {
    revalidate("/dashboard/approvals");
  } catch (error) {
    console.error("Approval dashboard revalidation failed after a policy update.", error);
  }

  return {
    status: "success",
    message:
      "Approval policy saved. New requests require " +
      policy.requiredApprovals +
      " independent approval(s) and expire after " +
      policy.requestExpiryDays +
      " days; existing requests keep their original quorum and expiry deadline.",
    resourceId: String(policy.requiredApprovals) + ":" + String(policy.requestExpiryDays),
  };
}) {
  const parsed = parseApprovalPolicyInput(formData.get("requiredApprovals"));
  if (!parsed.success) {
    return { status: "error", message: parsed.message };
  }

  let policy;
  try {
    policy = await updatePolicy({ requiredApprovals: parsed.requiredApprovals });
  } catch (error) {
    return {
      status: "error",
      message: mapApprovalPolicyError(error, FeatureApiError),
    };
  }

  try {
    revalidate("/dashboard/approvals");
  } catch (error) {
    console.error("Approval dashboard revalidation failed after a policy update.", error);
  }

  return {
    status: "success",
    message:
      "Approval quorum saved. New requests will use " +
      policy.requiredApprovals +
      " required approval(s); existing requests keep their original quorum.",
    resourceId: String(policy.requiredApprovals),
  };
}

