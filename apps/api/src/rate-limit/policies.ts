import type { EndpointRateLimitPolicy } from "./endpoint-rate-limit.guard.js";

export const ANALYTICS_INGESTION_RATE_LIMIT_MAX_REQUESTS = 30;
export const EVALUATION_STREAM_OPEN_RATE_LIMIT_MAX_REQUESTS = 20;
export const MANAGEMENT_RATE_LIMIT_WINDOW_MS = 60_000;

export const ANALYTICS_INGESTION_RATE_LIMIT = {
  scope: "analytics-ingestion",
  identity: "evaluationCredential",
  maxRequests: ANALYTICS_INGESTION_RATE_LIMIT_MAX_REQUESTS,
  windowMs: MANAGEMENT_RATE_LIMIT_WINDOW_MS,
} as const satisfies EndpointRateLimitPolicy;

export const EVALUATION_STREAM_OPEN_RATE_LIMIT = {
  scope: "evaluation-stream-open",
  identity: "evaluationCredential",
  maxRequests: EVALUATION_STREAM_OPEN_RATE_LIMIT_MAX_REQUESTS,
  windowMs: MANAGEMENT_RATE_LIMIT_WINDOW_MS,
} as const satisfies EndpointRateLimitPolicy;

export const EVALUATION_CREDENTIAL_ISSUE_RATE_LIMIT = {
  scope: "evaluation-credential-issue",
  identity: "managementPrincipal",
  maxRequests: 10,
  windowMs: 10 * 60_000,
} as const satisfies EndpointRateLimitPolicy;

export const EVALUATION_CREDENTIAL_REVOKE_RATE_LIMIT = {
  scope: "evaluation-credential-revoke",
  identity: "managementPrincipal",
  maxRequests: 30,
  windowMs: MANAGEMENT_RATE_LIMIT_WINDOW_MS,
} as const satisfies EndpointRateLimitPolicy;

export const AUDIT_EVENTS_READ_RATE_LIMIT = {
  scope: "audit-events-read",
  identity: "managementPrincipal",
  maxRequests: 60,
  windowMs: MANAGEMENT_RATE_LIMIT_WINDOW_MS,
} as const satisfies EndpointRateLimitPolicy;

// The approvals dashboard loads inbox, policy, and delegations concurrently.
// Each route intentionally retains a 60/min per-principal budget (180/min total);
// separate scopes prevent traffic to one read from throttling either of the others.
export const APPROVAL_REQUEST_READ_RATE_LIMIT = {
  scope: "approval-request-read",
  identity: "managementPrincipal",
  maxRequests: 60,
  windowMs: MANAGEMENT_RATE_LIMIT_WINDOW_MS,
} as const satisfies EndpointRateLimitPolicy;

export const APPROVAL_POLICY_READ_RATE_LIMIT = {
  scope: "approval-policy-read",
  identity: "managementPrincipal",
  maxRequests: 60,
  windowMs: MANAGEMENT_RATE_LIMIT_WINDOW_MS,
} as const satisfies EndpointRateLimitPolicy;

export const APPROVAL_DELEGATION_READ_RATE_LIMIT = {
  scope: "approval-delegation-read",
  identity: "managementPrincipal",
  maxRequests: 60,
  windowMs: MANAGEMENT_RATE_LIMIT_WINDOW_MS,
} as const satisfies EndpointRateLimitPolicy;

export const APPROVAL_CANCELLATION_RATE_LIMIT = {
  scope: "approval-cancellation",
  identity: "managementPrincipal",
  maxRequests: 10,
  windowMs: MANAGEMENT_RATE_LIMIT_WINDOW_MS,
} as const satisfies EndpointRateLimitPolicy;

export const APPROVAL_DECISION_RATE_LIMIT = {
  scope: "approval-decision",
  identity: "managementPrincipal",
  maxRequests: 10,
  windowMs: MANAGEMENT_RATE_LIMIT_WINDOW_MS,
} as const satisfies EndpointRateLimitPolicy;

export const ANALYTICS_STATS_READ_RATE_LIMIT = {
  scope: "analytics-stats-read",
  identity: "managementPrincipal",
  maxRequests: 30,
  windowMs: MANAGEMENT_RATE_LIMIT_WINDOW_MS,
} as const satisfies EndpointRateLimitPolicy;

export const EXPERIMENT_REPORT_READ_RATE_LIMIT = {
  scope: "experiment-report-read",
  identity: "managementPrincipal",
  maxRequests: 20,
  windowMs: MANAGEMENT_RATE_LIMIT_WINDOW_MS,
} as const satisfies EndpointRateLimitPolicy;

export const APPROVAL_DELEGATION_WRITE_RATE_LIMIT = {
  scope: "approval-delegation-write",
  identity: "managementPrincipal",
  maxRequests: 60,
  windowMs: MANAGEMENT_RATE_LIMIT_WINDOW_MS,
} as const satisfies EndpointRateLimitPolicy;

export const APPROVAL_POLICY_WRITE_RATE_LIMIT = {
  scope: "approval-policy-write",
  identity: "managementPrincipal",
  maxRequests: 10,
  windowMs: MANAGEMENT_RATE_LIMIT_WINDOW_MS,
} as const satisfies EndpointRateLimitPolicy;
