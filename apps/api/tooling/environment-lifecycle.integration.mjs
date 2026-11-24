import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import test from "node:test";
import "dotenv/config";

import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { EnvironmentService } from "../dist/environments/environment.service.js";
import { PrismaService } from "../dist/prisma/prisma.service.js";
import { ProjectService } from "../dist/projects/project.service.js";

test("environment ownership, per-project keys, scoped access and soft-archive lifecycle", async () => {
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
  const projectIds = [randomUUID(), randomUUID(), randomUUID()];
  const principal = { subject: randomUUID() };
  const otherPrincipal = { subject: randomUUID() };
  const userIds = [principal.subject, otherPrincipal.subject];

  try {
    await pool.query(
      'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW()), ($4, $5, $6, NOW())',
      [
        organizationIds[0],
        "Environment Test One",
        `environment-test-one-${organizationIds[0]}`,
        organizationIds[1],
        "Environment Test Two",
        `environment-test-two-${organizationIds[1]}`,
      ],
    );

    app = await NestFactory.createApplicationContext(AppModule, {
      logger: false,
    });
    prisma = app.get(PrismaService);
    for (const [index, userId] of userIds.entries()) {
      await pool.query(
        'INSERT INTO auth."user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES ($1, $2, $3, false, NOW(), NOW())',
        [userId, `Environment User ${index}`, `environment-user-${index}-${userId}@example.test`],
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
      archiveProject: (organizationId, projectId) =>
        projectService.archiveProject(principal, organizationId, projectId),
    };
    const environmentService = app.get(EnvironmentService);
    const environments = {
      createEnvironment: ({ organizationId, projectId, ...input }) =>
        environmentService.createEnvironment(principal, organizationId, projectId, input),
      listEnvironments: (organizationId, projectId) =>
        environmentService.listEnvironments(principal, organizationId, projectId),
      getEnvironment: (organizationId, projectId, environmentId) =>
        environmentService.getEnvironment(principal, organizationId, projectId, environmentId),
      updateEnvironment: (organizationId, projectId, environmentId, input) =>
        environmentService.updateEnvironment(principal, organizationId, projectId, environmentId, input),
      archiveEnvironment: (organizationId, projectId, environmentId) =>
        environmentService.archiveEnvironment(principal, organizationId, projectId, environmentId),
    };

    const [firstProject, secondProject, otherOrganizationProject] =
      await Promise.all([
        projects.createProject({
          organizationId: organizationIds[0],
          name: "Application One",
          slug: `application-one-${randomUUID().slice(0, 8)}`,
        }),
        projects.createProject({
          organizationId: organizationIds[0],
          name: "Application Two",
          slug: `application-two-${randomUUID().slice(0, 8)}`,
        }),
        projectService.createProject(otherPrincipal, organizationIds[1], {
          name: "Other Organization",
          slug: `other-organization-${randomUUID().slice(0, 8)}`,
        }),
      ]);
    projectIds.splice(
      0,
      projectIds.length,
      firstProject.id,
      secondProject.id,
      otherOrganizationProject.id,
    );

    const development = await environments.createEnvironment({
      organizationId: organizationIds[0],
      projectId: firstProject.id,
      name: "Development",
      key: "Development",
      description: "Local integration environment",
    });
    assert.equal(development.projectId, firstProject.id);
    assert.equal(development.key, "development");
    assert.equal(development.archivedAt, null);

    const staging = await environments.createEnvironment({
      organizationId: organizationIds[0],
      projectId: firstProject.id,
      name: "Staging",
      key: "staging",
    });
    const sameKeyInSecondProject = await environments.createEnvironment({
      organizationId: organizationIds[0],
      projectId: secondProject.id,
      name: "Development",
      key: "development",
    });
    const sameKeyInAnotherOrganization = await environmentService.createEnvironment(
      otherPrincipal,
      organizationIds[1],
      otherOrganizationProject.id,
      { name: "Development", key: "development" },
    );
    assert.equal(sameKeyInSecondProject.key, development.key);
    assert.equal(sameKeyInAnotherOrganization.key, development.key);

    await assert.rejects(
      () =>
        environments.createEnvironment({
          organizationId: organizationIds[0],
          projectId: firstProject.id,
          name: "Duplicate",
          key: "development",
        }),
      (error) => error.getStatus?.() === 409,
    );

    await assert.rejects(
      () =>
        environments.createEnvironment({
          organizationId: organizationIds[0],
          projectId: firstProject.id,
          name: "Invalid key",
          key: "not allowed",
        }),
      (error) => error.getStatus?.() === 400,
    );

    await assert.rejects(
      () =>
        environments.createEnvironment({
          organizationId: organizationIds[0],
          projectId: randomUUID(),
          name: "Missing project",
          key: "missing",
        }),
      (error) => error.getStatus?.() === 404,
    );

    await assert.rejects(
      () =>
        environmentService.createEnvironment(
          otherPrincipal,
          organizationIds[1],
          firstProject.id,
          { name: "Wrong organization", key: "wrong-organization" },
        ),
      (error) => error.getStatus?.() === 404,
    );

    assert.deepEqual(
      (await environments.listEnvironments(
        organizationIds[0],
        firstProject.id,
      )).map((environment) => environment.id),
      [development.id, staging.id],
    );
    assert.equal(
      await environments.getEnvironment(
        organizationIds[1],
        firstProject.id,
        development.id,
      ),
      null,
      "The same user cannot read an environment through the organization where they are only a member",
    );
    assert.deepEqual(
      await environmentService.listEnvironments(
        principal,
        organizationIds[1],
        firstProject.id,
      ),
      [],
      "A foreign parent project yields no environments even for a member in the requested organization",
    );
    assert.deepEqual(
      (await environmentService.listEnvironments(
        principal,
        organizationIds[1],
        otherOrganizationProject.id,
      )).map((row) => row.id),
      [sameKeyInAnotherOrganization.id],
    );
    await assert.rejects(
      () => environmentService.createEnvironment(
        principal,
        organizationIds[1],
        otherOrganizationProject.id,
        { name: "Member write", key: "member-write" },
      ),
      (error) => error.getStatus?.() === 403,
      "A member cannot create an environment even when they are an owner in another organization",
    );
    await assert.rejects(
      () => environmentService.updateEnvironment(
        principal,
        organizationIds[1],
        otherOrganizationProject.id,
        sameKeyInAnotherOrganization.id,
        { name: "Member update" },
      ),
      (error) => error.getStatus?.() === 403,
    );
    await assert.rejects(
      () => environmentService.archiveEnvironment(
        principal,
        organizationIds[1],
        otherOrganizationProject.id,
        sameKeyInAnotherOrganization.id,
      ),
      (error) => error.getStatus?.() === 403,
    );

    assert.equal(
      await environmentService.getEnvironment(
        otherPrincipal,
        organizationIds[1],
        otherOrganizationProject.id,
        development.id,
      ),
      null,
      "An organization owner cannot retrieve an environment through another project scope",
    );
    assert.equal(
      await environmentService.updateEnvironment(
        otherPrincipal,
        organizationIds[1],
        otherOrganizationProject.id,
        development.id,
        { name: "Cross-tenant mutation" },
      ),
      null,
    );
    assert.equal(
      await environmentService.archiveEnvironment(
        otherPrincipal,
        organizationIds[1],
        otherOrganizationProject.id,
        development.id,
      ),
      null,
    );
    await assert.rejects(
      () => environmentService.createEnvironment(
        principal,
        organizationIds[0],
        firstProject.id,
        { projectId: otherOrganizationProject.id, name: "Spoofed parent", key: "spoofed-parent" },
      ),
      (error) => error.getStatus?.() === 400,
      "The create payload cannot override its authorized parent project",
    );
    assert.equal(
      await environments.getEnvironment(
        organizationIds[0],
        secondProject.id,
        development.id,
      ),
      null,
      "An environment must be addressed through its own parent project",
    );

    const updated = await environments.updateEnvironment(
      organizationIds[0],
      firstProject.id,
      staging.id,
      { name: "Pre-production", key: "pre-production", description: null },
    );
    assert.equal(updated?.name, "Pre-production");
    assert.equal(updated?.key, "pre-production");
    assert.equal(updated?.description, null);

    await assert.rejects(
      () =>
        environments.updateEnvironment(
          organizationIds[0],
          firstProject.id,
          staging.id,
          { key: "development" },
        ),
      (error) => error.getStatus?.() === 409,
      "Environment key updates must respect the project-scoped unique constraint",
    );

    const archived = await environments.archiveEnvironment(
      organizationIds[0],
      firstProject.id,
      development.id,
    );
    assert.ok(archived?.archivedAt instanceof Date);
    assert.equal(
      await environments.getEnvironment(
        organizationIds[0],
        firstProject.id,
        development.id,
      ),
      null,
    );
    assert.deepEqual(
      (await environments.listEnvironments(
        organizationIds[0],
        firstProject.id,
      )).map((environment) => environment.id),
      [staging.id],
    );
    assert.equal(
      (await environments.archiveEnvironment(
        organizationIds[0],
        firstProject.id,
        development.id,
      ))?.id,
      development.id,
      "Archiving an already archived environment is idempotent",
    );
    await assert.rejects(
      () =>
        environments.createEnvironment({
          organizationId: organizationIds[0],
          projectId: firstProject.id,
          name: "Replacement",
          key: "development",
        }),
      (error) => error.getStatus?.() === 409,
      "Archived environment keys remain reserved",
    );

    await assert.rejects(
      () =>
        pool.query('DELETE FROM public.project WHERE "id" = $1', [
          firstProject.id,
        ]),
      /environment_project_id_fkey/,
      "The project FK must prevent deleting a project that still has environments",
    );

    await projects.archiveProject(organizationIds[0], secondProject.id);
    assert.deepEqual(
      await environments.listEnvironments(organizationIds[0], secondProject.id),
      [],
      "Environments under an archived project are not listed as active",
    );
    assert.equal(
      await environments.createEnvironment({
        organizationId: organizationIds[0],
        projectId: secondProject.id,
        name: "Cannot create",
        key: "cannot-create",
      }).catch((error) => error.getStatus?.()),
      404,
      "An archived project cannot accept new environments",
    );

    const archivedChild = await environments.archiveEnvironment(
      organizationIds[0],
      secondProject.id,
      sameKeyInSecondProject.id,
    );
    assert.ok(
      archivedChild?.archivedAt instanceof Date,
      "An environment can still be archived after its parent project is archived",
    );
    const storedEnvironment = await prisma.environment.findUnique({
      where: { id: sameKeyInSecondProject.id },
    });
    assert.ok(storedEnvironment, "Archiving a project must retain its environments");
    assert.ok(storedEnvironment.archivedAt instanceof Date);
  } finally {
    if (prisma) {
      await prisma.auditEvent.deleteMany({
        where: { organizationId: { in: organizationIds } },
      });
      await prisma.environment.deleteMany({
        where: { projectId: { in: projectIds } },
      });
      await prisma.project.deleteMany({
        where: { id: { in: projectIds } },
      });
    }
    if (projectIds.length > 0) {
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
    }
    await pool.end();
    if (app) await app.close();
  }
});
