import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";

import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from "@nestjs/common/constants";

import { BearerAuthGuard } from "../dist/auth/bearer-auth.guard.js";
import {
  ORGANIZATION_PERMISSION_METADATA,
  OrganizationPermissionGuard,
} from "../dist/organizations/organization-permission.guard.js";
import { EndpointRateLimitGuard, ENDPOINT_RATE_LIMIT_METADATA } from "../dist/rate-limit/endpoint-rate-limit.guard.js";
import {
  ANALYTICS_INGESTION_RATE_LIMIT,
  ANALYTICS_STATS_READ_RATE_LIMIT,
  APPROVAL_CANCELLATION_RATE_LIMIT,
  APPROVAL_DECISION_RATE_LIMIT,
  APPROVAL_DELEGATION_READ_RATE_LIMIT,
  APPROVAL_DELEGATION_WRITE_RATE_LIMIT,
  APPROVAL_POLICY_READ_RATE_LIMIT,
  APPROVAL_POLICY_WRITE_RATE_LIMIT,
  APPROVAL_REQUEST_READ_RATE_LIMIT,
  AUDIT_EVENTS_READ_RATE_LIMIT,
  EVALUATION_CREDENTIAL_ISSUE_RATE_LIMIT,
  EVALUATION_CREDENTIAL_REVOKE_RATE_LIMIT,
  EVALUATION_STREAM_OPEN_RATE_LIMIT,
  EXPERIMENT_REPORT_READ_RATE_LIMIT,
} from "../dist/rate-limit/policies.js";
import { AnalyticsEventsController } from "../dist/analytics/analytics-events.controller.js";
import { EvaluationEventsController } from "../dist/evaluation/evaluation-events.controller.js";
import { EvaluationCredentialGuard } from "../dist/evaluation/evaluation-credential.guard.js";
import { ORGANIZATION_PERMISSIONS, permissionsForOrganizationRoles } from "../dist/organizations/membership-authorization.service.js";
import { ProjectsController } from "../dist/projects/projects.controller.js";
import { EnvironmentsController } from "../dist/environments/environments.controller.js";
import { FeatureFlagsController } from "../dist/flags/feature-flags.controller.js";
import { EvaluationCredentialsController } from "../dist/evaluation/evaluation-credentials.controller.js";
import { AuditEventsController } from "../dist/audit/audit-events.controller.js";
import { ApprovalsController } from "../dist/approvals/approvals.controller.js";
import { ApprovalDelegationsController } from "../dist/approvals/approval-delegations.controller.js";
import { AnalyticsStatsController } from "../dist/analytics/analytics-stats.controller.js";
import { ExperimentReportingController } from "../dist/analytics/experiment-reporting.controller.js";

const organizationRoutes = [
  {
    controller: ProjectsController,
    routes: {
      listProjects: "project:read",
      createProject: "project:create",
      getProject: "project:read",
      updateProject: "project:update",
      archiveProject: "project:archive",
    },
  },
  {
    controller: EnvironmentsController,
    routes: {
      listEnvironments: "environment:read",
      createEnvironment: "environment:create",
      getEnvironment: "environment:read",
      updateEnvironment: "environment:update",
      archiveEnvironment: "environment:archive",
    },
  },
  {
    controller: FeatureFlagsController,
    routes: {
      listFlags: "flag:read",
      createFlag: "flag:create",
      getFlag: "flag:read",
      updateFlag: "flag:update",
      updateEnvironmentConfiguration: "flag:update",
      archiveFlag: "flag:archive",
    },
  },
  {
    controller: EvaluationCredentialsController,
    routes: {
      issue: { permission: "environment:update", rateLimit: EVALUATION_CREDENTIAL_ISSUE_RATE_LIMIT },
      revoke: { permission: "environment:update", rateLimit: EVALUATION_CREDENTIAL_REVOKE_RATE_LIMIT },
    },
  },
  {
    controller: AuditEventsController,
    routes: {
      list: { permission: "audit:read", rateLimit: AUDIT_EVENTS_READ_RATE_LIMIT },
    },
  },
  {
    controller: ApprovalsController,
    routes: {
      getPolicy: { permission: "approval:read", rateLimit: APPROVAL_POLICY_READ_RATE_LIMIT },
      updatePolicy: { permission: "approval:policy", rateLimit: APPROVAL_POLICY_WRITE_RATE_LIMIT },
      list: { permission: "flag:read", rateLimit: APPROVAL_REQUEST_READ_RATE_LIMIT },
      approve: { permission: "flag:read", rateLimit: APPROVAL_DECISION_RATE_LIMIT },
      reject: { permission: "flag:read", rateLimit: APPROVAL_DECISION_RATE_LIMIT },
      cancel: { permission: "flag:update", rateLimit: APPROVAL_CANCELLATION_RATE_LIMIT },
    },
  },
  {
    controller: ApprovalDelegationsController,
    routes: {
      list: { permission: "flag:read", rateLimit: APPROVAL_DELEGATION_READ_RATE_LIMIT },
      create: { permission: "approval:delegate", rateLimit: APPROVAL_DELEGATION_WRITE_RATE_LIMIT },
      accept: { permission: "flag:read", rateLimit: APPROVAL_DELEGATION_WRITE_RATE_LIMIT },
      decline: { permission: "flag:read", rateLimit: APPROVAL_DELEGATION_WRITE_RATE_LIMIT },
      revoke: { permission: "flag:read", rateLimit: APPROVAL_DELEGATION_WRITE_RATE_LIMIT },
    },
  },
  {
    controller: AnalyticsStatsController,
    routes: {
      getDailyStats: { permission: "analytics:read", rateLimit: ANALYTICS_STATS_READ_RATE_LIMIT },
    },
  },
  {
    controller: ExperimentReportingController,
    routes: {
      getReport: { permission: "analytics:read", rateLimit: EXPERIMENT_REPORT_READ_RATE_LIMIT },
    },
  },
];

test("every organization-scoped HTTP route declares its operation-specific permission and ordered guards", () => {
  for (const { controller, routes } of organizationRoutes) {
    const controllerPath = Reflect.getMetadata(PATH_METADATA, controller);
    assert.equal(
      typeof controllerPath === "string" && controllerPath.startsWith("organizations/:organizationId"),
      true,
      controller.name + " must be rooted under an organization route parameter",
    );

    const prototype = controller.prototype;
    const routeMethods = Object.getOwnPropertyNames(prototype).filter((name) => {
      if (name === "constructor") return false;
      const handler = prototype[name];
      return typeof handler === "function" && Reflect.hasMetadata(PATH_METADATA, handler);
    });
    assert.deepEqual(
      routeMethods.sort(),
      Object.keys(routes).sort(),
      controller.name + " route inventory must match the reviewed authorization matrix",
    );

    for (const [methodName, routePolicy] of Object.entries(routes)) {
      const expectedPermission = typeof routePolicy === "string" ? routePolicy : routePolicy.permission;
      const expectedRateLimit = typeof routePolicy === "string" ? null : routePolicy.rateLimit;
      const handler = prototype[methodName];
      assert.equal(typeof handler, "function");
      assert.notEqual(
        Reflect.getMetadata(METHOD_METADATA, handler),
        undefined,
        controller.name + "." + methodName + " must declare an HTTP method",
      );
      assert.equal(
        Reflect.getMetadata(ORGANIZATION_PERMISSION_METADATA, handler),
        expectedPermission,
        controller.name + "." + methodName + " must require " + expectedPermission,
      );
      assert.deepEqual(
        Reflect.getMetadata(GUARDS_METADATA, handler),
        expectedRateLimit
          ? [BearerAuthGuard, EndpointRateLimitGuard, OrganizationPermissionGuard]
          : [BearerAuthGuard, OrganizationPermissionGuard],
        controller.name + "." + methodName + " must authenticate, apply any endpoint limit, then check organization membership",
      );
      assert.deepEqual(
        Reflect.getMetadata(ENDPOINT_RATE_LIMIT_METADATA, handler) ?? null,
        expectedRateLimit,
        controller.name + "." + methodName + " must carry only its reviewed endpoint rate-limit policy",
      );
    }
  }
});

test("evaluation ingestion and SSE routes apply credential-scoped endpoint budgets after credential validation", () => {
  const cases = [
    [AnalyticsEventsController, "ingest", ANALYTICS_INGESTION_RATE_LIMIT],
    [EvaluationEventsController, "open", EVALUATION_STREAM_OPEN_RATE_LIMIT],
  ];
  for (const [controller, methodName, policy] of cases) {
    const handler = controller.prototype[methodName];
    assert.deepEqual(Reflect.getMetadata(ENDPOINT_RATE_LIMIT_METADATA, handler), policy);
    assert.deepEqual(Reflect.getMetadata(GUARDS_METADATA, controller), [EvaluationCredentialGuard]);
    assert.deepEqual(Reflect.getMetadata(GUARDS_METADATA, handler), [EndpointRateLimitGuard]);
  }
});

test("owner, admin and member role grants remain least-privilege and explicit", () => {
  const owner = permissionsForOrganizationRoles("owner");
  const admin = permissionsForOrganizationRoles("admin");
  const member = permissionsForOrganizationRoles("member");

  assert.deepEqual(owner, [...ORGANIZATION_PERMISSIONS]);
  assert.deepEqual(
    admin,
    ORGANIZATION_PERMISSIONS.filter((permission) =>
      permission !== "organization:delete" && permission !== "approval:policy",
    ),
  );
  assert.deepEqual(member, [
    "organization:read",
    "project:read",
    "environment:read",
    "flag:read",
    "analytics:read",
  ]);

  for (const privilegedPermission of [
    "project:create",
    "project:update",
    "project:archive",
    "environment:create",
    "environment:update",
    "environment:archive",
    "flag:create",
    "flag:update",
    "flag:archive",
    "audit:read",
    "approval:read",
    "approval:decide",
  ]) {
    assert.equal(owner.includes(privilegedPermission), true, "owner: " + privilegedPermission);
    assert.equal(admin.includes(privilegedPermission), true, "admin: " + privilegedPermission);
    assert.equal(member.includes(privilegedPermission), false, "member denied: " + privilegedPermission);
  }

  assert.equal(owner.includes("organization:delete"), true);
  assert.equal(admin.includes("organization:delete"), false);
  assert.equal(member.includes("organization:delete"), false);
});
