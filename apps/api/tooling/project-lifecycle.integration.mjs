import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import test from "node:test";
import "dotenv/config";

import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { PrismaService } from "../dist/prisma/prisma.service.js";
import { ProjectService } from "../dist/projects/project.service.js";

test("project ownership, uniqueness, update and soft-archive lifecycle use the canonical organization", async () => {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(
    connectionString,
    "DATABASE_URL must target disposable PostgreSQL for this integration test",
  );

  const pool = new Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 5_000,
  });
  let app;
  let prisma;
  const organizationIds = [randomUUID(), randomUUID()];
  const principal = { subject: randomUUID() };
  const otherPrincipal = { subject: randomUUID() };
  const userIds = [principal.subject, otherPrincipal.subject];

  try {
    app = await NestFactory.createApplicationContext(AppModule, {
      logger: false,
    });
    prisma = app.get(PrismaService);

    await pool.query(
      'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW()), ($4, $5, $6, NOW())',
      [
        organizationIds[0],
        "Project Test One",
        `project-test-one-${organizationIds[0]}`,
        organizationIds[1],
        "Project Test Two",
        `project-test-two-${organizationIds[1]}`,
      ],
    );

    for (const [index, userId] of userIds.entries()) {
      await pool.query(
        'INSERT INTO auth."user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES ($1, $2, $3, false, NOW(), NOW())',
        [userId, `Project User ${index}`, `project-user-${index}-${userId}@example.test`],
      );
    }
    for (const [userId, organizationId, role] of [
      [principal.subject, organizationIds[0], "owner"],
      [principal.subject, organizationIds[1], "member"],
      [otherPrincipal.subject, organizationIds[1], "owner"],
    ]) {
      await pool.query(
        'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") VALUES ($1, $2, $3, $4, NOW())',
        [randomUUID(), organizationId, userId, role],
      );
    }

    const projectService = app.get(ProjectService);
    const projects = {
      createProject: ({ organizationId, ...input }) =>
        projectService.createProject(principal, organizationId, input),
      listProjects: (organizationId) =>
        projectService.listProjects(principal, organizationId),
      getProject: (organizationId, projectId) =>
        projectService.getProject(principal, organizationId, projectId),
      updateProject: (organizationId, projectId, input) =>
        projectService.updateProject(principal, organizationId, projectId, input),
      archiveProject: (organizationId, projectId) =>
        projectService.archiveProject(principal, organizationId, projectId),
    };

    const first = await projects.createProject({
      organizationId: organizationIds[0],
      name: "Billing",
      slug: "billing",
      description: "Billing controls",
    });
    assert.equal(first.organizationId, organizationIds[0]);
    assert.equal(first.name, "Billing");
    assert.equal(first.archivedAt, null);

    // The slug namespace is an organization, not a global project namespace.
    const secondOrganizationProject = await projectService.createProject(
      otherPrincipal,
      organizationIds[1],
      { name: "Billing", slug: "billing" },
    );
    assert.equal(secondOrganizationProject.organizationId, organizationIds[1]);

    await assert.rejects(
      () =>
        projects.createProject({
          organizationId: organizationIds[0],
          name: "Another Billing",
          slug: "billing",
        }),
      (error) => error.getStatus?.() === 409,
    );

    await assert.rejects(
      () =>
        projects.createProject({
          organizationId: organizationIds[0],
          name: "Invalid slug",
          slug: "not allowed",
        }),
      (error) => error.getStatus?.() === 400,
    );

    await assert.rejects(
      () =>
        projects.createProject({
          organizationId: `missing-${randomUUID()}`,
          name: "Orphan",
          slug: "orphan",
        }),
      (error) => error.getStatus?.() === 403,
    );

    const found = await projects.getProject(organizationIds[0], first.id);
    assert.equal(found?.id, first.id);
    assert.equal(
      await projects.getProject(organizationIds[1], first.id),
      null,
      "A project lookup scoped to another organization must not return the row",
    );
    assert.equal(
      (await projectService.getProject(principal, organizationIds[1], secondOrganizationProject.id))?.id,
      secondOrganizationProject.id,
      "The same user can read the organization where they hold the member role",
    );
    assert.deepEqual(
      (await projectService.listProjects(principal, organizationIds[1])).map((project) => project.id),
      [secondOrganizationProject.id],
    );
    assert.equal(
      await projectService.updateProject(
        otherPrincipal,
        organizationIds[1],
        first.id,
        { name: "Cross-tenant project mutation" },
      ),
      null,
    );
    assert.equal(
      await projectService.archiveProject(
        otherPrincipal,
        organizationIds[1],
        first.id,
      ),
      null,
    );

    await assert.rejects(
      () => projectService.createProject(principal, organizationIds[1], {
        name: "Member cannot create",
        slug: "member-cannot-create",
      }),
      (error) => error.getStatus?.() === 403,
      "A member cannot create projects even when the user is an owner elsewhere",
    );
    await assert.rejects(
      () => projectService.updateProject(principal, organizationIds[1], secondOrganizationProject.id, {
        name: "Member cannot update",
      }),
      (error) => error.getStatus?.() === 403,
    );
    await assert.rejects(
      () => projectService.archiveProject(principal, organizationIds[1], secondOrganizationProject.id),
      (error) => error.getStatus?.() === 403,
    );
    await assert.rejects(
      () => projectService.createProject(principal, organizationIds[0], {
        organizationId: organizationIds[1],
        name: "Spoofed organization",
        slug: "spoofed-organization",
      }),
      (error) => error.getStatus?.() === 400,
      "The create payload cannot override the authorized organization",
    );

    const updated = await projects.updateProject(organizationIds[0], first.id, {
      name: "Billing Platform",
      description: null,
    });
    assert.equal(updated?.name, "Billing Platform");
    assert.equal(updated?.description, null);

    assert.deepEqual(
      (await projects.listProjects(organizationIds[0])).map((project) => project.id),
      [first.id],
    );

    const archived = await projects.archiveProject(organizationIds[0], first.id);
    assert.ok(archived?.archivedAt instanceof Date);
    assert.equal(await projects.getProject(organizationIds[0], first.id), null);
    assert.deepEqual(await projects.listProjects(organizationIds[0]), []);
    assert.equal(
      (await projects.archiveProject(organizationIds[0], first.id))?.id,
      first.id,
      "Archiving an already archived project is idempotent",
    );
    assert.equal(
      await projects.updateProject(organizationIds[0], first.id, {
        name: "Should not change",
      }),
      null,
      "Archived projects cannot be updated",
    );

    await assert.rejects(
      () =>
        pool.query('DELETE FROM auth.organization WHERE "id" = $1', [
          organizationIds[0],
        ]),
      /project_organization_id_fkey/,
      "The cross-schema FK must prevent deleting an organization that still owns projects",
    );
  } finally {
    if (prisma) {
      await prisma.auditEvent.deleteMany({
        where: { organizationId: { in: organizationIds } },
      });
      await prisma.project.deleteMany({
        where: { organizationId: { in: organizationIds } },
      });
    }
    await pool.query(
      'DELETE FROM auth.member WHERE "userId" = ANY($1::text[])',
      [userIds],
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
    if (app) await app.close();
  }
});
