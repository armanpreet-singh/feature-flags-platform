import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import test from "node:test";
import { NestFactory, Reflector } from "@nestjs/core";

import { AppModule } from "../dist/app.module.js";
import {
  MembershipAuthorizationService,
  ORGANIZATION_PERMISSIONS,
  ORGANIZATION_ROLES,
  parseOrganizationRoles,
  permissionsForOrganizationRoles,
} from "../dist/organizations/membership-authorization.service.js";
import {
  OrganizationPermissionGuard,
  RequireOrganizationPermission,
} from "../dist/organizations/organization-permission.guard.js";

class AuthorizationProbeController {
  readProjects() {}
  createProjects() {}
  deleteOrganization() {}
}

function decoratedHandler(methodName, permission) {
  const descriptor = Object.getOwnPropertyDescriptor(
    AuthorizationProbeController.prototype,
    methodName,
  );
  assert.ok(descriptor);
  RequireOrganizationPermission(permission)(
    AuthorizationProbeController.prototype,
    methodName,
    descriptor,
  );
  return descriptor.value;
}

const readProjectsHandler = decoratedHandler("readProjects", "project:read");
const createProjectsHandler = decoratedHandler("createProjects", "project:create");

function executionContext({
  handler = createProjectsHandler,
  principal,
  organizationId,
  extraRequestProperties = {},
} = {}) {
  const request = {
    headers: {},
    params: organizationId === undefined ? {} : { organizationId },
    ...(principal === undefined ? {} : { principal }),
    ...extraRequestProperties,
  };
  return {
    request,
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => handler,
    getClass: () => AuthorizationProbeController,
  };
}

test("maps Better Auth default membership roles to product permissions", async () => {
  assert.deepEqual(ORGANIZATION_ROLES, ["owner", "admin", "member"]);
  assert.deepEqual(parseOrganizationRoles("owner, admin,owner, unknown, "), [
    "owner",
    "admin",
  ]);
  assert.deepEqual(parseOrganizationRoles("unknown, custom"), []);
  assert.deepEqual(
    permissionsForOrganizationRoles("owner"),
    [...ORGANIZATION_PERMISSIONS],
  );
  assert.equal(
    permissionsForOrganizationRoles("admin").includes("organization:delete"),
    false,
  );
  assert.equal(
    permissionsForOrganizationRoles("admin").includes("project:create"),
    true,
  );
  assert.equal(
    permissionsForOrganizationRoles("owner").includes("flag:update"),
    true,
  );
  assert.equal(
    permissionsForOrganizationRoles("owner").includes("flag:archive"),
    true,
  );
  assert.equal(
    permissionsForOrganizationRoles("admin").includes("flag:update"),
    true,
  );
  assert.equal(
    permissionsForOrganizationRoles("admin").includes("flag:archive"),
    true,
  );
  assert.equal(
    permissionsForOrganizationRoles("member").includes("flag:update"),
    false,
  );
  assert.equal(
    permissionsForOrganizationRoles("member").includes("flag:archive"),
    false,
  );
  assert.equal(
    permissionsForOrganizationRoles("member").includes("analytics:read"),
    true,
  );
  assert.equal(
    permissionsForOrganizationRoles("owner").includes("audit:read"),
    true,
  );
  assert.equal(
    permissionsForOrganizationRoles("admin").includes("audit:read"),
    true,
  );
  assert.equal(permissionsForOrganizationRoles("owner").includes("approval:read"), true);
  assert.equal(permissionsForOrganizationRoles("owner").includes("approval:decide"), true);
  assert.equal(permissionsForOrganizationRoles("owner").includes("approval:policy"), true);
  assert.equal(permissionsForOrganizationRoles("admin").includes("approval:read"), true);
  assert.equal(permissionsForOrganizationRoles("admin").includes("approval:decide"), true);
  assert.equal(permissionsForOrganizationRoles("admin").includes("approval:policy"), false);
  assert.equal(permissionsForOrganizationRoles("member").includes("approval:read"), false);
  assert.equal(permissionsForOrganizationRoles("member").includes("approval:decide"), false);
  assert.equal(permissionsForOrganizationRoles("member").includes("approval:policy"), false);
  assert.equal(
    permissionsForOrganizationRoles("member").includes("audit:read"),
    false,
    "audit history is restricted to owners and admins",
  );
  assert.deepEqual(permissionsForOrganizationRoles("member"), [
    "organization:read",
    "project:read",
    "environment:read",
    "flag:read",
    "analytics:read",
  ]);
  assert.deepEqual(
    permissionsForOrganizationRoles("admin, member"),
    permissionsForOrganizationRoles("admin"),
  );
  assert.deepEqual(permissionsForOrganizationRoles("custom-role"), []);
});

test("organization guard requires a verified principal and explicit organization target", async () => {
  let serviceCalls = 0;
  const guard = new OrganizationPermissionGuard(new Reflector(), {
    async requirePermission(principal, organizationId, permission) {
      serviceCalls += 1;
      return {
        subject: principal.subject,
        organizationId,
        roles: ["admin"],
        permissions: [permission],
      };
    },
  });

  await assert.rejects(
    () => guard.canActivate(executionContext({ organizationId: "org-a" })),
    (error) => error.getStatus?.() === 401,
  );
  await assert.rejects(
    () =>
      guard.canActivate(executionContext({ principal: { subject: "user-1" } })),
    (error) => error.getStatus?.() === 400,
  );
  await assert.rejects(
    () =>
      guard.canActivate(
        executionContext({
          principal: { subject: "user-1" },
          organizationId: "org-a",
          handler: function unannotatedHandler() {},
        }),
      ),
    (error) => error.getStatus?.() === 403,
  );
  assert.equal(serviceCalls, 0);

  const requestContext = executionContext({
    principal: { subject: "user-1" },
    organizationId: "org-a",
  });
  assert.equal(await guard.canActivate(requestContext), true);
  assert.deepEqual(requestContext.request.organizationMembership, {
    subject: "user-1",
    organizationId: "org-a",
    roles: ["admin"],
    permissions: ["project:create"],
  });
  assert.equal(serviceCalls, 1);
});

test("database-backed authorization checks user and organization membership together", async () => {
  const databaseUrl = process.env.DATABASE_URL;
  assert.ok(
    databaseUrl,
    "DATABASE_URL must target disposable PostgreSQL for this integration test",
  );
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 1,
    connectionTimeoutMillis: 5_000,
  });
  let app;
  const organizationIds = [randomUUID(), randomUUID()];
  const users = {
    owner: randomUUID(),
    admin: randomUUID(),
    member: randomUUID(),
    stranger: randomUUID(),
  };
  const userIds = Object.values(users);

  try {
    await pool.query(
      'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW()), ($4, $5, $6, NOW())',
      [
        organizationIds[0],
        "Authorization One",
        "authorization-one-" + organizationIds[0],
        organizationIds[1],
        "Authorization Two",
        "authorization-two-" + organizationIds[1],
      ],
    );

    for (const [role, userId] of Object.entries(users)) {
      await pool.query(
        'INSERT INTO auth."user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES ($1, $2, $3, false, NOW(), NOW())',
        [
          userId,
          "Authorization " + role,
          "authorization-" + role + "-" + userId + "@example.test",
        ],
      );
    }

    const memberships = [
      [users.owner, organizationIds[0], "owner"],
      [users.owner, organizationIds[1], "member"],
      [users.admin, organizationIds[0], "admin"],
      [users.member, organizationIds[0], "member"],
    ];
    for (const [userId, organizationId, role] of memberships) {
      await pool.query(
        'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") VALUES ($1, $2, $3, $4, NOW())',
        [randomUUID(), organizationId, userId, role],
      );
    }

    app = await NestFactory.createApplicationContext(AppModule, {
      logger: false,
    });
    const authorization = app.get(MembershipAuthorizationService);
    const guard = app.get(OrganizationPermissionGuard);

    const ownerMembership = await authorization.requirePermission(
      { subject: users.owner },
      organizationIds[0],
      "organization:delete",
    );
    assert.deepEqual(ownerMembership.roles, ["owner"]);
    assert.ok(ownerMembership.permissions.includes("environment:archive"));
    assert.ok(
      ownerMembership.permissions.includes("flag:update"),
      "owners may update flag metadata and environment configurations",
    );
    assert.ok(ownerMembership.permissions.includes("flag:archive"));
    await authorization.requirePermission(
      { subject: users.owner },
      organizationIds[0],
      "flag:archive",
    );

    const adminContext = executionContext({
      handler: createProjectsHandler,
      principal: { subject: users.admin },
      organizationId: organizationIds[0],
    });
    assert.equal(await guard.canActivate(adminContext), true);
    assert.deepEqual(adminContext.request.organizationMembership.roles, [
      "admin",
    ]);
    const adminFlagUpdate = await authorization.requirePermission(
      { subject: users.admin },
      organizationIds[0],
      "flag:update",
    );
    assert.ok(adminFlagUpdate.permissions.includes("flag:update"));
    const adminFlagArchive = await authorization.requirePermission(
      { subject: users.admin },
      organizationIds[0],
      "flag:archive",
    );
    assert.ok(adminFlagArchive.permissions.includes("flag:archive"));
    await assert.rejects(
      () =>
        authorization.requirePermission(
          { subject: users.admin },
          organizationIds[0],
          "organization:delete",
        ),
      (error) => error.getStatus?.() === 403,
    );

    const memberContext = executionContext({
      handler: readProjectsHandler,
      principal: { subject: users.member },
      organizationId: organizationIds[0],
    });
    assert.equal(await guard.canActivate(memberContext), true);
    await assert.rejects(
      () =>
        authorization.requirePermission(
          { subject: users.member },
          organizationIds[0],
          "flag:update",
        ),
      (error) => error.getStatus?.() === 403,
    );
    await assert.rejects(
      () =>
        authorization.requirePermission(
          { subject: users.member },
          organizationIds[0],
          "flag:archive",
        ),
      (error) => error.getStatus?.() === 403,
    );
    await assert.rejects(
      () =>
        guard.canActivate(
          executionContext({
            handler: createProjectsHandler,
            principal: { subject: users.member },
            organizationId: organizationIds[0],
          }),
        ),
      (error) => error.getStatus?.() === 403,
    );

    // The owner has a different role in the second organization. Client-supplied
    // active-organization context cannot elevate the role for this target.
    await assert.rejects(
      () =>
        guard.canActivate(
          executionContext({
            principal: { subject: users.owner },
            organizationId: organizationIds[1],
            extraRequestProperties: {
              session: { activeOrganizationId: organizationIds[0] },
            },
          }),
        ),
      (error) => error.getStatus?.() === 403,
    );

    // An arbitrary organization ID in body/query/session cannot create membership.
    await assert.rejects(
      () =>
        guard.canActivate(
          executionContext({
            principal: { subject: users.stranger },
            organizationId: organizationIds[0],
            extraRequestProperties: {
              body: { organizationId: organizationIds[0] },
              query: { organizationId: organizationIds[0] },
              session: { activeOrganizationId: organizationIds[0] },
            },
          }),
        ),
      (error) => error.getStatus?.() === 403,
    );

    await assert.rejects(
      () =>
        authorization.requirePermission(
          { subject: users.stranger },
          organizationIds[1],
          "organization:read",
        ),
      (error) => error.getStatus?.() === 403,
    );
  } finally {
    if (app) await app.close();
    await pool.query(
      'DELETE FROM auth.member WHERE "organizationId" = ANY($1::text[])',
      [organizationIds],
    );
    await pool.query(
      'DELETE FROM auth.organization WHERE "id" = ANY($1::text[])',
      [organizationIds],
    );
    await pool.query(
      'DELETE FROM auth."user" WHERE "id" = ANY($1::text[])',
      [userIds],
    );
    await pool.end();
  }
});
