import assert from "node:assert/strict";
import { test } from "node:test";

import {
  canRequesterCancelApprovalRequest,
  getApprovalErrorNotice,
  getApprovalExpiryPresentation,
  mapApprovalCancellationError,
  performApprovalRequestCancellation,
  getApprovalNotice,
  getApprovalRequesterLabel,
  isApprovalRequestId,
  mapApprovalDashboardError,
  parseApprovalFilters,
  parseApprovalPolicyInput,
  parseApprovalDelegationCreateInput,
  mapApprovalDelegationCreateError,
  mapApprovalDelegationTransitionError,
  performApprovalDelegationCreate,
  performApprovalDelegationTransition,
  performApprovalPolicyUpdate,
  presentApprovalDelegation,
  performFlagConfigurationProposal,
  summarizeApprovalConfiguration,
} from "../lib/approval-dashboard.mjs";

class TestFeatureApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const projectId = "11111111-1111-4111-8111-111111111111";
const flagId = "22222222-2222-4222-8222-222222222222";
const environmentId = "33333333-3333-4333-8333-333333333333";

test("approval filters default to pending and enforce a bounded cursor", () => {
  assert.deepEqual(parseApprovalFilters({}), {
    success: true,
    status: "pending",
    filters: { status: "pending", limit: 50 },
  });
  assert.deepEqual(parseApprovalFilters({ status: "all" }), {
    success: true,
    status: "all",
    filters: { limit: 50 },
  });
  assert.equal(parseApprovalFilters({ status: "approved" }).success, true);
  assert.deepEqual(parseApprovalFilters({ status: "cancelled" }), {
    success: true,
    status: "cancelled",
    filters: { status: "cancelled", limit: 50 },
  });
  assert.equal(parseApprovalFilters({ status: ["pending"] }).success, false);
  assert.equal(parseApprovalFilters({ status: "waiting" }).success, false);
  assert.equal(parseApprovalFilters({ cursor: "not-a-uuid" }).success, false);
  assert.equal(
    parseApprovalFilters({
      cursor: "44444444-4444-4444-8444-444444444444",
    }).success,
    true,
  );
});

test("expiry presentation distinguishes pending deadlines from expired history", () => {
  assert.deepEqual(getApprovalExpiryPresentation("pending"), {
    deadlineLabel: "Expires",
    expiredLabel: null,
    expiredNotice: null,
  });
  assert.deepEqual(getApprovalExpiryPresentation("expired"), {
    deadlineLabel: "Expiry deadline",
    expiredLabel: "Expired",
    expiredNotice:
      "This request expired before a decision. Its proposed configuration was not applied; recorded votes and the original quorum remain in its history.",
  });
  assert.deepEqual(getApprovalExpiryPresentation("cancelled"), {
    deadlineLabel: "Expiry deadline",
    expiredLabel: null,
    expiredNotice: null,
  });
});

test("approval summaries expose only state, rollout and targeting counts", () => {
  const summary = summarizeApprovalConfiguration({
    enabled: true,
    rolloutPercentage: 35,
    targeting: {
      rules: [{ attribute: "country", operator: "eq", value: "private-value" }],
      segments: [{ key: "internal-users", rules: [{ secret: "private-value" }] }],
    },
  });
  assert.deepEqual(summary, {
    enabledLabel: "Enabled",
    rolloutLabel: "35% rollout",
    targetingLabel: "1 targeting rules · 1 segments",
  });
  assert.equal(JSON.stringify(summary).includes("private-value"), false);
});

test("cancelled and expired requests are filterable with bounded cursors", () => {
  assert.equal(
    parseApprovalFilters({
      status: "cancelled",
      cursor: "44444444-4444-4444-8444-444444444444",
    }).success,
    true,
  );
  assert.deepEqual(parseApprovalFilters({ status: "expired" }), {
    success: true,
    status: "expired",
    filters: { status: "expired", limit: 50 },
  });
  assert.deepEqual(
    parseApprovalFilters({
      status: "expired",
      cursor: "44444444-4444-4444-8444-444444444444",
    }),
    {
      success: true,
      status: "expired",
      filters: {
        status: "expired",
        cursor: "44444444-4444-4444-8444-444444444444",
        limit: 50,
      },
    },
  );
  assert.equal(parseApprovalFilters({ status: "waiting" }).success, false);
});

test("only the original requester sees cancellation for a pending request", () => {
  const ownPending = { status: "pending", requestedBy: "subject-current" };
  assert.equal(canRequesterCancelApprovalRequest(ownPending, "subject-current"), true);
  assert.equal(canRequesterCancelApprovalRequest(ownPending, "subject-other"), false);
  assert.equal(canRequesterCancelApprovalRequest({ ...ownPending, status: "approved" }, "subject-current"), false);
  assert.equal(canRequesterCancelApprovalRequest({ ...ownPending, status: "cancelled" }, "subject-current"), false);
  assert.equal(canRequesterCancelApprovalRequest({ ...ownPending, requestedBy: 42 }, "subject-current"), false);
});

test("requester labels do not expose actor identifiers", () => {
  assert.equal(getApprovalRequesterLabel("subject-123", "subject-123"), "You");
  assert.equal(
    getApprovalRequesterLabel("subject-private", "subject-current"),
    "Another organization member",
  );
});

test("approval request IDs require canonical UUID syntax", () => {
  assert.equal(isApprovalRequestId("44444444-4444-4444-8444-444444444444"), true);
  assert.equal(isApprovalRequestId("not-a-uuid"), false);
  assert.equal(isApprovalRequestId(["44444444-4444-4444-8444-444444444444"]), false);
});

test("configuration proposal validates scope and boolean input before calling the API", async () => {
  let calls = 0;
  const formData = new FormData();
  formData.set("enabled", "true");

  const invalidScope = await performFlagConfigurationProposal({
    projectId: "bad",
    flagId,
    environmentId,
    formData,
    requestConfiguration: async () => { calls += 1; return { id: "approval" }; },
    FeatureApiError: TestFeatureApiError,
    revalidate: () => {},
  });
  assert.equal(invalidScope.status, "error");

  const invalidValue = await performFlagConfigurationProposal({
    projectId,
    flagId,
    environmentId,
    formData: new FormData(),
    requestConfiguration: async () => { calls += 1; return { id: "approval" }; },
    FeatureApiError: TestFeatureApiError,
    revalidate: () => {},
  });
  assert.equal(invalidValue.status, "error");
  assert.equal(calls, 0);
});

test("configuration proposal submits a change request and refreshes both dashboards", async () => {
  const formData = new FormData();
  formData.set("enabled", "false");
  const calls = [];
  const refreshed = [];
  const result = await performFlagConfigurationProposal({
    projectId,
    flagId,
    environmentId,
    formData,
    requestConfiguration: async (...args) => {
      calls.push(args);
      return { id: "55555555-5555-4555-8555-555555555555" };
    },
    FeatureApiError: TestFeatureApiError,
    revalidate: (path) => refreshed.push(path),
  });

  assert.deepEqual(calls, [[
    projectId,
    flagId,
    environmentId,
    { enabled: false },
  ]]);
  assert.deepEqual(refreshed, ["/dashboard", "/dashboard/approvals"]);
  assert.deepEqual(result, {
    status: "success",
    message: "Change request submitted. The current configuration stays active until approval is complete.",
    resourceId: "55555555-5555-4555-8555-555555555555",
  });
});

test("approval proposal errors map permission, conflict and unexpected failures safely", async () => {
  assert.equal(
    mapApprovalDashboardError(new TestFeatureApiError("Forbidden.", 403), TestFeatureApiError, "request"),
    "Only organization owners and admins can request configuration changes.",
  );
  assert.equal(
    mapApprovalDashboardError(new TestFeatureApiError("Already pending.", 409), TestFeatureApiError, "request"),
    "Already pending.",
  );
  assert.equal(
    mapApprovalDashboardError(new Error("private stack"), TestFeatureApiError, "request"),
    "The configuration request could not be submitted. Try again.",
  );
  assert.equal(
    getApprovalNotice("decision-recorded"),
    "Your approval decision was recorded.",
  );
  assert.equal(
    getApprovalNotice("request-cancelled"),
    "Your approval request was cancelled. Its history is available in the cancelled filter.",
  );
  assert.equal(
    getApprovalErrorNotice("conflict"),
    "The request is no longer pending or the requested action was already recorded.",
  );
  assert.equal(
    getApprovalErrorNotice("not-requester"),
    "Only the original requester with permission to update flags can cancel this request.",
  );
  assert.equal(getApprovalErrorNotice("unknown"), null);
});

test("cache revalidation failure does not turn a submitted proposal into an error", async () => {
  const formData = new FormData();
  formData.set("enabled", "true");
  const logs = [];
  const originalConsoleError = console.error;
  console.error = (...args) => logs.push(args);
  try {
    const result = await performFlagConfigurationProposal({
      projectId,
      flagId,
      environmentId,
      formData,
      requestConfiguration: async () => ({ id: "66666666-6666-4666-8666-666666666666" }),
      FeatureApiError: TestFeatureApiError,
      revalidate: () => { throw new Error("cache failure"); },
    });
    assert.equal(result.status, "success");
    assert.equal(logs.length, 2);
  } finally {
    console.error = originalConsoleError;
  }
});

test("approval cancellation error mapping distinguishes requester, missing and stale requests", () => {
  assert.equal(
    mapApprovalCancellationError(new TestFeatureApiError("private", 403), TestFeatureApiError),
    "Only the original requester with permission to update flags can cancel this request.",
  );
  assert.equal(
    mapApprovalCancellationError(new TestFeatureApiError("private", 404), TestFeatureApiError),
    "The approval request is no longer available in this organization.",
  );
  assert.equal(
    mapApprovalCancellationError(new TestFeatureApiError("private", 409), TestFeatureApiError),
    "This request is no longer pending and cannot be cancelled.",
  );
  assert.equal(
    mapApprovalCancellationError(new Error("private stack"), TestFeatureApiError),
    "The approval request could not be cancelled. Try again.",
  );
});

test("approval cancellation rejects an invalid request ID without calling the API", async () => {
  let calls = 0;
  const result = await performApprovalRequestCancellation({
    approvalRequestId: "not-a-uuid",
    cancelRequest: async () => { calls += 1; },
    FeatureApiError: TestFeatureApiError,
    revalidate: () => {},
  });
  assert.deepEqual(result, {
    status: "error",
    code: "invalid",
    message: "The approval request identifier is invalid.",
  });
  assert.equal(calls, 0);
});

test("approval cancellation calls the API and refreshes both dashboards", async () => {
  const calls = [];
  const refreshed = [];
  const requestId = "77777777-7777-4777-8777-777777777777";
  const result = await performApprovalRequestCancellation({
    approvalRequestId: requestId,
    cancelRequest: async (...args) => { calls.push(args); },
    FeatureApiError: TestFeatureApiError,
    revalidate: (path) => refreshed.push(path),
  });
  assert.deepEqual(calls, [[requestId]]);
  assert.deepEqual(refreshed, ["/dashboard", "/dashboard/approvals"]);
  assert.deepEqual(result, {
    status: "success",
    message: "Approval request cancelled. Its votes remain in the request history and the active configuration is unchanged.",
  });
});

test("approval cancellation maps authorization, stale-state and unavailable errors safely", async () => {
  const expected = [
    [403, "Only the original requester with permission to update flags can cancel this request."],
    [404, "The approval request is no longer available in this organization."],
    [409, "This request is no longer pending and cannot be cancelled."],
  ];
  for (const [status, message] of expected) {
    const result = await performApprovalRequestCancellation({
      approvalRequestId: "88888888-8888-4888-8888-888888888888",
      cancelRequest: async () => { throw new TestFeatureApiError("private API detail", status); },
      FeatureApiError: TestFeatureApiError,
      revalidate: () => { throw new Error("must not revalidate a failed cancellation"); },
    });
    assert.equal(result.status, "error");
    assert.equal(result.message, message);
    assert.equal(result.code, status === 403 ? "not-requester" : status === 404 ? "not-found" : "conflict");
  }

  const unavailable = await performApprovalRequestCancellation({
    approvalRequestId: "88888888-8888-4888-8888-888888888888",
    cancelRequest: async () => { throw new Error("private stack trace"); },
    FeatureApiError: TestFeatureApiError,
    revalidate: () => {},
  });
  assert.deepEqual(unavailable, {
    status: "error",
    code: "unavailable",
    message: "The approval request could not be cancelled. Try again.",
  });
});

test("cancellation revalidation failure does not reverse a successful API mutation", async () => {
  const logs = [];
  const originalConsoleError = console.error;
  console.error = (...args) => logs.push(args);
  try {
    const result = await performApprovalRequestCancellation({
      approvalRequestId: "99999999-9999-4999-8999-999999999999",
      cancelRequest: async () => {},
      FeatureApiError: TestFeatureApiError,
      revalidate: () => { throw new Error("cache failure"); },
    });
    assert.equal(result.status, "success");
    assert.equal(logs.length, 2);
  } finally {
    console.error = originalConsoleError;
  }
});

test("approval policy input validates quorum, expiry and delegation opt-in", () => {
  for (const quorum of ["1", "2", "3", "4", "5"]) {
    for (const expiryDays of ["1", "7", "14", "29", "30"]) {
      for (const delegationEnabled of ["true", "false"]) {
        assert.deepEqual(
          parseApprovalPolicyInput(quorum, expiryDays, delegationEnabled),
          {
            success: true,
            requiredApprovals: Number(quorum),
            requestExpiryDays: Number(expiryDays),
            approvalDelegationEnabled: delegationEnabled === "true",
          },
        );
      }
    }
  }

  for (const value of [undefined, null, "", "0", "6", "1.5", "02", " 2", "2 ", 2, ["2"]]) {
    assert.equal(parseApprovalPolicyInput(value, "7", "false").success, false);
  }
  for (const value of [undefined, null, "", "0", "31", "1.5", "01", "1e1", " 7", "7 ", 7, ["7"]]) {
    assert.equal(parseApprovalPolicyInput("2", value, "false").success, false);
  }
  for (const value of [undefined, null, "", "1", "0", "yes", true, ["true"]]) {
    assert.equal(parseApprovalPolicyInput("2", "7", value).success, false);
  }
});

test("approval policy update validates all fields before calling the API", async () => {
  let calls = 0;
  const updatePolicy = async () => {
    calls += 1;
    return {
      requiredApprovals: 2,
      requestExpiryDays: 14,
      approvalDelegationEnabled: false,
    };
  };
  const formData = (quorum, expiryDays, delegationEnabled = "false") => {
    const data = new FormData();
    data.set("requiredApprovals", quorum);
    data.set("requestExpiryDays", expiryDays);
    data.set("approvalDelegationEnabled", delegationEnabled);
    return data;
  };

  const invalidQuorum = await performApprovalPolicyUpdate({
    formData: formData("6", "14"),
    updatePolicy,
    FeatureApiError: TestFeatureApiError,
    revalidate: () => {},
  });
  assert.deepEqual(invalidQuorum, {
    status: "error",
    message: "Choose between one and five required approvals.",
  });

  const invalidExpiry = await performApprovalPolicyUpdate({
    formData: formData("2", "31"),
    updatePolicy,
    FeatureApiError: TestFeatureApiError,
    revalidate: () => {},
  });
  assert.deepEqual(invalidExpiry, {
    status: "error",
    message: "Choose an expiry window from one through thirty days.",
  });

  const invalidDelegation = await performApprovalPolicyUpdate({
    formData: formData("2", "14", "yes"),
    updatePolicy,
    FeatureApiError: TestFeatureApiError,
    revalidate: () => {},
  });
  assert.deepEqual(invalidDelegation, {
    status: "error",
    message: "Choose whether approval delegation is enabled or disabled.",
  });
  assert.equal(calls, 0);
});

test("approval policy update submits quorum, expiry and delegation opt-in together", async () => {
  const formData = new FormData();
  formData.set("requiredApprovals", "3");
  formData.set("requestExpiryDays", "14");
  formData.set("approvalDelegationEnabled", "true");
  const calls = [];
  const refreshed = [];
  const result = await performApprovalPolicyUpdate({
    formData,
    updatePolicy: async (...args) => {
      calls.push(args);
      return {
        requiredApprovals: 3,
        requestExpiryDays: 14,
        approvalDelegationEnabled: true,
      };
    },
    FeatureApiError: TestFeatureApiError,
    revalidate: (path) => refreshed.push(path),
  });

  assert.deepEqual(calls, [[{
    requiredApprovals: 3,
    requestExpiryDays: 14,
    approvalDelegationEnabled: true,
  }]]);
  assert.deepEqual(refreshed, ["/dashboard/approvals"]);
  assert.deepEqual(result, {
    status: "success",
    message: "Approval policy saved. New requests require 3 independent approval(s), expire after 14 days, and delegation is enabled. Existing requests keep their original quorum, expiry deadline and voter snapshot.",
    resourceId: "3:14:true",
  });
});

test("approval policy update maps owner permission and invalid policy errors safely", async () => {
  const formData = new FormData();
  formData.set("requiredApprovals", "2");
  formData.set("requestExpiryDays", "14");
  formData.set("approvalDelegationEnabled", "false");
  const expected = [
    [403, "Only organization owners can change the approval policy."],
    [409, "There are not enough other eligible organization owners or admins for that quorum."],
    [400, "Choose a quorum from one through five and an expiry window from one through thirty days."],
  ];

  for (const [status, message] of expected) {
    const result = await performApprovalPolicyUpdate({
      formData,
      updatePolicy: async () => {
        throw new TestFeatureApiError("private API detail", status);
      },
      FeatureApiError: TestFeatureApiError,
      revalidate: () => {},
    });
    assert.deepEqual(result, { status: "error", message });
  }
});

test("unexpected approval policy update failures do not leak internal details", async () => {
  const formData = new FormData();
  formData.set("requiredApprovals", "2");
  formData.set("requestExpiryDays", "14");
  formData.set("approvalDelegationEnabled", "false");
  const result = await performApprovalPolicyUpdate({
    formData,
    updatePolicy: async () => {
      throw new Error("private stack trace");
    },
    FeatureApiError: TestFeatureApiError,
    revalidate: () => {},
  });
  assert.deepEqual(result, {
    status: "error",
    message: "The approval policy could not be updated. Try again.",
  });
});

test("policy cache revalidation failure does not turn a saved policy into an error", async () => {
  const formData = new FormData();
  formData.set("requiredApprovals", "4");
  formData.set("requestExpiryDays", "21");
  formData.set("approvalDelegationEnabled", "false");
  const logs = [];
  const originalConsoleError = console.error;
  console.error = (...args) => logs.push(args);
  try {
    const result = await performApprovalPolicyUpdate({
      formData,
      updatePolicy: async () => ({
        requiredApprovals: 4,
        requestExpiryDays: 21,
        approvalDelegationEnabled: false,
      }),
      FeatureApiError: TestFeatureApiError,
      revalidate: () => { throw new Error("cache failure"); },
    });
    assert.equal(result.status, "success");
    assert.equal(logs.length, 1);
  } finally {
    console.error = originalConsoleError;
  }
});

test("delegation creation input accepts an email and an integer duration from one to thirty days", () => {
  for (const durationDays of ["1", "7", "14", "30"]) {
    assert.deepEqual(
      parseApprovalDelegationCreateInput("  MEMBER@Example.com ", durationDays),
      {
        success: true,
        delegateEmail: "member@example.com",
        durationDays: Number(durationDays),
      },
    );
  }
  for (const email of [undefined, null, "", "not-an-email", "two words@example.com", "x".repeat(255) + "@example.com"]) {
    assert.equal(parseApprovalDelegationCreateInput(email, "30").success, false);
  }
  for (const duration of [undefined, null, "", "0", "31", "1.5", "01", "1e1", " 7", "7 ", 7, ["7"]]) {
    assert.equal(parseApprovalDelegationCreateInput("member@example.com", duration).success, false);
  }
});

test("delegation creation rejects invalid form data without resolving a member or calling the API", async () => {
  let resolutions = 0;
  let creates = 0;
  const formData = new FormData();
  formData.set("delegateEmail", "bad-email");
  formData.set("durationDays", "30");
  const result = await performApprovalDelegationCreate({
    formData,
    currentSubject: "current-subject",
    resolveDelegateSubject: async () => {
      resolutions += 1;
      return "other-subject";
    },
    createDelegation: async () => {
      creates += 1;
    },
    FeatureApiError: TestFeatureApiError,
    revalidate: () => {},
  });
  assert.equal(result.status, "error");
  assert.equal(resolutions, 0);
  assert.equal(creates, 0);
});

test("delegation creation resolves the email server-side, creates a pending grant and refreshes the dashboard", async () => {
  const formData = new FormData();
  formData.set("delegateEmail", "MEMBER@example.com");
  formData.set("durationDays", "14");
  const resolved = [];
  const calls = [];
  const refreshed = [];
  const result = await performApprovalDelegationCreate({
    formData,
    currentSubject: "delegator-subject",
    resolveDelegateSubject: async (email) => {
      resolved.push(email);
      return "delegate-subject";
    },
    createDelegation: async (...args) => calls.push(args),
    FeatureApiError: TestFeatureApiError,
    revalidate: (path) => refreshed.push(path),
  });

  assert.deepEqual(resolved, ["member@example.com"]);
  assert.deepEqual(calls, [[{
    delegateSubject: "delegate-subject",
    durationDays: 14,
  }]]);
  assert.deepEqual(refreshed, ["/dashboard/approvals"]);
  assert.deepEqual(result, {
    status: "success",
    message: "Delegation request sent. It becomes active only after the selected member accepts.",
  });
  assert.equal(JSON.stringify(result).includes("delegate-subject"), false);
});

test("delegation creation rejects missing members and self-delegation", async () => {
  const formData = new FormData();
  formData.set("delegateEmail", "member@example.com");
  formData.set("durationDays", "30");
  let creates = 0;
  const missing = await performApprovalDelegationCreate({
    formData,
    currentSubject: "current-subject",
    resolveDelegateSubject: async () => null,
    createDelegation: async () => { creates += 1; },
    FeatureApiError: TestFeatureApiError,
    revalidate: () => {},
  });
  assert.deepEqual(missing, {
    status: "error",
    message: "That email does not belong to an active member of this organization.",
  });

  const self = await performApprovalDelegationCreate({
    formData,
    currentSubject: "current-subject",
    resolveDelegateSubject: async () => "current-subject",
    createDelegation: async () => { creates += 1; },
    FeatureApiError: TestFeatureApiError,
    revalidate: () => {},
  });
  assert.deepEqual(self, {
    status: "error",
    message: "You cannot delegate approval authority to yourself.",
  });
  assert.equal(creates, 0);
});

test("delegation creation maps authorization, tenant, disabled-policy and slot errors", () => {
  const expected = [
    [403, "Only active organization owners and admins can create approval delegations."],
    [404, "That email does not belong to an active member of this organization."],
    [409, "Delegation is disabled or an incoming or outgoing delegation slot is already occupied."],
    [400, "Check the selected member and delegation duration, then try again."],
  ];
  for (const [status, message] of expected) {
    assert.equal(
      mapApprovalDelegationCreateError(
        new TestFeatureApiError("private API detail", status),
        TestFeatureApiError,
      ),
      message,
    );
  }
  assert.equal(
    mapApprovalDelegationCreateError(new Error("private stack"), TestFeatureApiError),
    "The approval delegation could not be created. Try again.",
  );
});

test("delegation create cache revalidation failure does not reverse the committed grant", async () => {
  const formData = new FormData();
  formData.set("delegateEmail", "member@example.com");
  formData.set("durationDays", "30");
  const logs = [];
  const originalConsoleError = console.error;
  console.error = (...args) => logs.push(args);
  try {
    const result = await performApprovalDelegationCreate({
      formData,
      currentSubject: "delegator",
      resolveDelegateSubject: async () => "delegate",
      createDelegation: async () => {},
      FeatureApiError: TestFeatureApiError,
      revalidate: () => { throw new Error("cache failure"); },
    });
    assert.equal(result.status, "success");
    assert.equal(logs.length, 1);
  } finally {
    console.error = originalConsoleError;
  }
});

test("delegation transition validates the identifier before calling the API", async () => {
  let calls = 0;
  const result = await performApprovalDelegationTransition({
    delegationId: "not-a-uuid",
    operation: "accept",
    transition: async () => { calls += 1; },
    FeatureApiError: TestFeatureApiError,
    revalidate: () => {},
  });
  assert.deepEqual(result, {
    status: "error",
    message: "The delegation identifier is invalid.",
  });
  assert.equal(calls, 0);
});

test("accept, decline and revoke transitions use the supplied endpoint and refresh the dashboard", async () => {
  const expected = [
    ["accept", "Delegation accepted. Eligible future requests may now include you as an approver."],
    ["decline", "Delegation declined. It will not authorize approval decisions."],
    ["revoke", "Delegation revoked. Uncast delegated votes are no longer authorized."],
  ];
  for (const [operation, message] of expected) {
    const calls = [];
    const refreshed = [];
    const result = await performApprovalDelegationTransition({
      delegationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      operation,
      transition: async (...args) => calls.push(args),
      FeatureApiError: TestFeatureApiError,
      revalidate: (path) => refreshed.push(path),
    });
    assert.deepEqual(calls, [["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"]]);
    assert.deepEqual(refreshed, ["/dashboard/approvals"]);
    assert.deepEqual(result, { status: "success", message });
  }
});

test("delegation transitions map authorization and stale state errors without leaking details", () => {
  assert.equal(
    mapApprovalDelegationTransitionError(new TestFeatureApiError("secret", 403), TestFeatureApiError, "revoke"),
    "Only the grantor or an organization owner can revoke this delegation.",
  );
  assert.equal(
    mapApprovalDelegationTransitionError(new TestFeatureApiError("secret", 403), TestFeatureApiError, "accept"),
    "Only the intended delegate can change this pending delegation.",
  );
  assert.equal(
    mapApprovalDelegationTransitionError(new TestFeatureApiError("secret", 404), TestFeatureApiError, "decline"),
    "This delegation is no longer available in the active organization.",
  );
  assert.equal(
    mapApprovalDelegationTransitionError(new TestFeatureApiError("secret", 409), TestFeatureApiError, "accept"),
    "This delegation is no longer pending or active, or its expiry has passed.",
  );
  assert.equal(
    mapApprovalDelegationTransitionError(new Error("private stack"), TestFeatureApiError, "accept"),
    "The delegation could not be updated. Refresh and try again.",
  );
});

test("delegation transition cache revalidation failure does not reverse the API mutation", async () => {
  const logs = [];
  const originalConsoleError = console.error;
  console.error = (...args) => logs.push(args);
  try {
    const result = await performApprovalDelegationTransition({
      delegationId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      operation: "revoke",
      transition: async () => {},
      FeatureApiError: TestFeatureApiError,
      revalidate: () => { throw new Error("cache failure"); },
    });
    assert.equal(result.status, "success");
    assert.equal(logs.length, 1);
  } finally {
    console.error = originalConsoleError;
  }
});

test("delegation presentation exposes only safe labels and the current user's permitted controls", () => {
  const delegation = {
    id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    organizationId: "private-organization-id",
    delegatorSubject: "private-delegator-subject",
    delegateSubject: "private-delegate-subject",
    status: "pending",
    durationDays: 14,
    createdAt: "2026-12-01T00:00:00.000Z",
    expiresAt: "2026-12-15T00:00:00.000Z",
    acceptedAt: null,
  };

  const outgoing = presentApprovalDelegation(delegation, "private-delegator-subject", "admin");
  assert.equal(outgoing.directionLabel, "Outgoing delegation");
  assert.equal(outgoing.canRevoke, true);
  assert.equal(outgoing.canAccept, false);
  assert.equal(outgoing.canDecline, false);

  const incoming = presentApprovalDelegation(delegation, "private-delegate-subject", "member");
  assert.equal(incoming.directionLabel, "Incoming delegation");
  assert.equal(incoming.canAccept, true);
  assert.equal(incoming.canDecline, true);
  assert.equal(incoming.canRevoke, false);

  const owner = presentApprovalDelegation(delegation, "another-owner", "owner");
  assert.equal(owner.directionLabel, "Organization delegation");
  assert.equal(owner.canRevoke, true);
  assert.equal(owner.canAccept, false);
  assert.equal(owner.canDecline, false);

  assert.deepEqual(Object.keys(incoming).sort(), [
    "acceptedAt",
    "canAccept",
    "canDecline",
    "canRevoke",
    "createdAt",
    "directionLabel",
    "durationDays",
    "expiresAt",
    "id",
    "status",
    "summary",
  ]);
  assert.equal(JSON.stringify(incoming).includes("private-delegator-subject"), false);
  assert.equal(JSON.stringify(incoming).includes("private-delegate-subject"), false);
  assert.equal(JSON.stringify(incoming).includes("private-organization-id"), false);
});

test("delegation presentation does not offer lifecycle controls for terminal grants", () => {
  const terminal = {
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    delegatorSubject: "grantor",
    delegateSubject: "delegate",
    status: "revoked",
    durationDays: 30,
    createdAt: "2026-12-01T00:00:00.000Z",
    expiresAt: "2026-12-31T00:00:00.000Z",
    acceptedAt: null,
  };
  const result = presentApprovalDelegation(terminal, "grantor", "owner");
  assert.equal(result.canRevoke, false);
  assert.equal(result.canAccept, false);
  assert.equal(result.canDecline, false);
});
