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

  try {
    app = await NestFactory.createApplicationContext(AppModule, {
      logger: false,
    });
    prisma = app.get(PrismaService);
    const projects = app.get(ProjectService);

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
    const secondOrganizationProject = await projects.createProject({
      organizationId: organizationIds[1],
      name: "Billing",
      slug: "billing",
    });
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
      (error) => error.getStatus?.() === 404,
    );

    const found = await projects.getProject(organizationIds[0], first.id);
    assert.equal(found?.id, first.id);
    assert.equal(
      await projects.getProject(organizationIds[1], first.id),
      null,
      "A project lookup scoped to another organization must not return the row",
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
      (error) => error.code === "23503",
      "The cross-schema FK must prevent deleting an organization that still owns projects",
    );
  } finally {
    if (prisma) {
      await prisma.project.deleteMany({
        where: { organizationId: { in: organizationIds } },
      });
    }
    await pool.query(
      'DELETE FROM auth.organization WHERE "id" = ANY($1::text[])',
      [organizationIds],
    );
    await pool.end();
    if (app) await app.close();
  }
});
