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
import { ORGANIZATION_PERMISSIONS, permissionsForOrganizationRoles } from "../dist/organizations/membership-authorization.service.js";
import { ProjectsController } from "../dist/projects/projects.controller.js";
import { EnvironmentsController } from "../dist/environments/environments.controller.js";
import { FeatureFlagsController } from "../dist/flags/feature-flags.controller.js";
import { EvaluationCredentialsController } from "../dist/evaluation/evaluation-credentials.controller.js";
import { AuditEventsController } from "../dist/audit/audit-events.controller.js";
import { ApprovalsController } from "../dist/approvals/approvals.controller.js";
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
      issue: "environment:update",
      revoke: "environment:update",
    },
  },
  {
    controller: AuditEventsController,
    routes: {
      list: "audit:read",
    },
  },
  {
    controller: ApprovalsController,
    routes: {
      list: "approval:read",
      approve: "approval:decide",
      reject: "approval:decide",
    },
  },
  {
    controller: AnalyticsStatsController,
    routes: {
      getDailyStats: "analytics:read",
    },
  },
  {
    controller: ExperimentReportingController,
    routes: {
      getReport: "analytics:read",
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

    for (const [methodName, expectedPermission] of Object.entries(routes)) {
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
        [BearerAuthGuard, OrganizationPermissionGuard],
        controller.name + "." + methodName + " must authenticate before checking organization membership",
      );
    }
  }
});

test("owner, admin and member role grants remain least-privilege and explicit", () => {
  const owner = permissionsForOrganizationRoles("owner");
  const admin = permissionsForOrganizationRoles("admin");
  const member = permissionsForOrganizationRoles("member");

  assert.deepEqual(owner, [...ORGANIZATION_PERMISSIONS]);
  assert.deepEqual(
    admin,
    ORGANIZATION_PERMISSIONS.filter((permission) => permission !== "organization:delete"),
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
