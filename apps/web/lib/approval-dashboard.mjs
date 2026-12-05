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
 * @param {unknown} approvalDelegationEnabledValue
 * @returns {{success: true; requiredApprovals: number; requestExpiryDays: number; approvalDelegationEnabled: boolean} | {success: false; message: string}}
 */
export function parseApprovalPolicyInput(requiredApprovalsValue, requestExpiryDaysValue, approvalDelegationEnabledValue) {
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

  if (approvalDelegationEnabledValue !== "true" && approvalDelegationEnabledValue !== "false") {
    return {
      success: false,
      message: "Choose whether approval delegation is enabled or disabled.",
    };
  }

  return {
    success: true,
    requiredApprovals: Number(requiredApprovalsValue),
    requestExpiryDays: Number(requestExpiryDaysValue),
    approvalDelegationEnabled: approvalDelegationEnabledValue === "true",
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
 * Update owner-managed quorum, expiry and delegation opt-in through the existing
 * policy API. The API audits the change; request snapshots remain immutable.
 * @param {{
 *   formData: FormData;
 *   updatePolicy: (input: {requiredApprovals: number; requestExpiryDays: number; approvalDelegationEnabled: boolean}) =>
 *     Promise<{requiredApprovals: number; requestExpiryDays: number; approvalDelegationEnabled: boolean}>;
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
    formData.get("approvalDelegationEnabled"),
  );
  if (!parsed.success) {
    return { status: "error", message: parsed.message };
  }

  let policy;
  try {
    policy = await updatePolicy({
      requiredApprovals: parsed.requiredApprovals,
      requestExpiryDays: parsed.requestExpiryDays,
      approvalDelegationEnabled: parsed.approvalDelegationEnabled,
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
      " independent approval(s), expire after " +
      policy.requestExpiryDays +
      " days, and delegation is " +
      (policy.approvalDelegationEnabled ? "enabled" : "disabled") +
      ". Existing requests keep their original quorum, expiry deadline and voter snapshot.",
    resourceId:
      String(policy.requiredApprovals) +
      ":" +
      String(policy.requestExpiryDays) +
      ":" +
      String(policy.approvalDelegationEnabled),
  };
}


/**
 * Parse the target member email and finite grant duration from the dashboard form.
 * The email is resolved to a current organization member only on the server.
 * @param {unknown} delegateEmailValue
 * @param {unknown} durationDaysValue
 * @returns {{success: true; delegateEmail: string; durationDays: number} | {success: false; message: string}}
 */
export function parseApprovalDelegationCreateInput(delegateEmailValue, durationDaysValue) {
  if (
    typeof delegateEmailValue !== "string" ||
    delegateEmailValue.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(delegateEmailValue.trim())
  ) {
    return {
      success: false,
      message: "Enter the email address of an active member of this organization.",
    };
  }
  if (
    typeof durationDaysValue !== "string" ||
    !/^(?:[1-9]|[12][0-9]|30)$/.test(durationDaysValue)
  ) {
    return {
      success: false,
      message: "Choose a delegation duration from one through thirty days.",
    };
  }
  return {
    success: true,
    delegateEmail: delegateEmailValue.trim().toLowerCase(),
    durationDays: Number(durationDaysValue),
  };
}

/**
 * Map grant creation errors without returning internal subject or tenant details.
 * @param {unknown} error
 * @param {new (...args: any[]) => Error & {status?: number}} FeatureApiError
 */
export function mapApprovalDelegationCreateError(error, FeatureApiError) {
  if (error instanceof FeatureApiError && error.status === 403) {
    return "Only active organization owners and admins can create approval delegations.";
  }
  if (error instanceof FeatureApiError && error.status === 404) {
    return "That email does not belong to an active member of this organization.";
  }
  if (error instanceof FeatureApiError && error.status === 409) {
    return "Delegation is disabled or an incoming or outgoing delegation slot is already occupied.";
  }
  if (error instanceof FeatureApiError && [400, 422].includes(error.status)) {
    return "Check the selected member and delegation duration, then try again.";
  }
  return "The approval delegation could not be created. Try again.";
}

/**
 * Resolve the email server-side, then create an accepted-only, finite delegation.
 * @param {{
 *   formData: FormData;
 *   currentSubject: string;
 *   resolveDelegateSubject: (email: string) => Promise<string | null>;
 *   createDelegation: (input: {delegateSubject: string; durationDays: number}) => Promise<unknown>;
 *   FeatureApiError: new (...args: any[]) => Error & {status?: number};
 *   revalidate: (path: string) => void;
 * }} dependencies
 * @returns {Promise<{status: "error"; message: string} | {status: "success"; message: string}>}
 */
export async function performApprovalDelegationCreate({
  formData,
  currentSubject,
  resolveDelegateSubject,
  createDelegation,
  FeatureApiError,
  revalidate,
}) {
  const parsed = parseApprovalDelegationCreateInput(
    formData.get("delegateEmail"),
    formData.get("durationDays"),
  );
  if (!parsed.success) return { status: "error", message: parsed.message };

  try {
    const delegateSubject = await resolveDelegateSubject(parsed.delegateEmail);
    if (typeof delegateSubject !== "string" || delegateSubject.length === 0) {
      return {
        status: "error",
        message: "That email does not belong to an active member of this organization.",
      };
    }
    if (delegateSubject === currentSubject) {
      return { status: "error", message: "You cannot delegate approval authority to yourself." };
    }
    await createDelegation({
      delegateSubject,
      durationDays: parsed.durationDays,
    });
  } catch (error) {
    return {
      status: "error",
      message: mapApprovalDelegationCreateError(error, FeatureApiError),
    };
  }

  try {
    revalidate("/dashboard/approvals");
  } catch (error) {
    console.error("Approval dashboard revalidation failed after delegation creation.", error);
  }
  return {
    status: "success",
    message: "Delegation request sent. It becomes active only after the selected member accepts.",
  };
}

/**
 * Map acceptance/decline/revocation failures without leaking internal details.
 * @param {unknown} error
 * @param {new (...args: any[]) => Error & {status?: number}} FeatureApiError
 * @param {"accept" | "decline" | "revoke"} operation
 */
export function mapApprovalDelegationTransitionError(error, FeatureApiError, operation) {
  if (error instanceof FeatureApiError && error.status === 403) {
    return operation === "revoke"
      ? "Only the grantor or an organization owner can revoke this delegation."
      : "Only the intended delegate can change this pending delegation.";
  }
  if (error instanceof FeatureApiError && error.status === 404) {
    return "This delegation is no longer available in the active organization.";
  }
  if (error instanceof FeatureApiError && error.status === 409) {
    return "This delegation is no longer pending or active, or its expiry has passed.";
  }
  return "The delegation could not be updated. Refresh and try again.";
}

/**
 * Apply one permitted grant-state transition through its existing API endpoint.
 * @param {{
 *   delegationId: unknown;
 *   operation: "accept" | "decline" | "revoke";
 *   transition: (id: string) => Promise<unknown>;
 *   FeatureApiError: new (...args: any[]) => Error & {status?: number};
 *   revalidate: (path: string) => void;
 * }} dependencies
 * @returns {Promise<{status: "error"; message: string} | {status: "success"; message: string}>}
 */
export async function performApprovalDelegationTransition({
  delegationId,
  operation,
  transition,
  FeatureApiError,
  revalidate,
}) {
  if (!isApprovalRequestId(delegationId)) {
    return { status: "error", message: "The delegation identifier is invalid." };
  }
  try {
    await transition(delegationId);
  } catch (error) {
    return {
      status: "error",
      message: mapApprovalDelegationTransitionError(error, FeatureApiError, operation),
    };
  }

  try {
    revalidate("/dashboard/approvals");
  } catch (error) {
    console.error("Approval dashboard revalidation failed after a delegation transition.", error);
  }
  const messages = {
    accept: "Delegation accepted. Eligible future requests may now include you as an approver.",
    decline: "Delegation declined. It will not authorize approval decisions.",
    revoke: "Delegation revoked. Uncast delegated votes are no longer authorized.",
  };
  return { status: "success", message: messages[operation] };
}


/**
 * Produce a minimal, identity-safe view model for one delegation. Raw Better Auth
 * subjects are used only for server-side comparisons and are never returned.
 * @param {{
 *   id: string;
 *   delegatorSubject: string;
 *   delegateSubject: string;
 *   status: "pending" | "active" | "declined" | "revoked" | "expired";
 *   durationDays: number;
 *   createdAt: string;
 *   expiresAt: string;
 *   acceptedAt: string | null;
 * }} delegation
 * @param {string} currentSubject
 * @param {string} currentRole
 */
export function presentApprovalDelegation(delegation, currentSubject, currentRole) {
  const isGrantor = delegation.delegatorSubject === currentSubject;
  const isDelegate = delegation.delegateSubject === currentSubject;
  const isOrganizationOwner = currentRole.split(",").map((role) => role.trim()).includes("owner");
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
}
