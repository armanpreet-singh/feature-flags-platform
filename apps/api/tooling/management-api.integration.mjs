import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { Pool } from "pg";
import test from "node:test";
import "dotenv/config";

import { NestFactory } from "@nestjs/core";
import { FastifyAdapter } from "@nestjs/platform-fastify";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

import { AppModule } from "../dist/app.module.js";
import { PrismaService } from "../dist/prisma/prisma.service.js";

test("project and environment management HTTP routes enforce bearer, membership, role and tenant scope", async (t) => {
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
  const keyPair = await generateKeyPair("EdDSA");
  const publicJwk = {
    ...(await exportJWK(keyPair.publicKey)),
    kid: "management-api-test-key",
    alg: "EdDSA",
    use: "sig",
    key_ops: ["verify"],
  };
  const jwksServer = createServer((request, response) => {
    if (request.method !== "GET" || request.url !== "/api/auth/jwks") {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      "content-type": "application/json",
      "cache-control": "public, max-age=600",
    });
    response.end(JSON.stringify({ keys: [publicJwk] }));
  });

  let app;
  let prisma;
  let apiOrigin;
  const organizationIds = [randomUUID(), randomUUID()];
  const users = {
    owner: randomUUID(),
    member: randomUUID(),
    secondOrganizationOwner: randomUUID(),
    outsider: randomUUID(),
  };
  const userIds = Object.values(users);

  try {
    await new Promise((resolve, reject) => {
      jwksServer.once("error", reject);
      jwksServer.listen(0, "127.0.0.1", resolve);
    });
    const jwksAddress = jwksServer.address();
    assert.ok(jwksAddress && typeof jwksAddress === "object");
    const authOrigin = "http://127.0.0.1:" + jwksAddress.port;

    process.env.NODE_ENV = "test";
    process.env.AUTH_JWT_ISSUER = authOrigin;
    process.env.AUTH_JWT_AUDIENCE = "feature-flags-api";
    process.env.AUTH_JWKS_URL = authOrigin + "/api/auth/jwks";

    await pool.query(
      'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW()), ($4, $5, $6, NOW())',
      [
        organizationIds[0],
        "Management Test One",
        "management-test-one-" + organizationIds[0],
        organizationIds[1],
        "Management Test Two",
        "management-test-two-" + organizationIds[1],
      ],
    );

    for (const [role, userId] of Object.entries(users)) {
      await pool.query(
        'INSERT INTO auth."user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES ($1, $2, $3, false, NOW(), NOW())',
        [
          userId,
          "Management " + role,
          "management-" + role + "-" + userId + "@example.test",
        ],
      );
    }

    const memberships = [
      [users.owner, organizationIds[0], "owner"],
      [users.owner, organizationIds[1], "member"],
      [users.member, organizationIds[0], "member"],
      [users.secondOrganizationOwner, organizationIds[1], "owner"],
    ];
    for (const [userId, organizationId, role] of memberships) {
      await pool.query(
        'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") VALUES ($1, $2, $3, $4, NOW())',
        [randomUUID(), organizationId, userId, role],
      );
    }

    app = await NestFactory.create(
      AppModule,
      new FastifyAdapter({ logger: false }),
      { logger: false },
    );
    await app.listen(0, "127.0.0.1");
    apiOrigin = await app.getUrl();
    prisma = app.get(PrismaService);

    async function issueToken(subject) {
      return new SignJWT({})
        .setProtectedHeader({ alg: "EdDSA", kid: "management-api-test-key" })
        .setIssuer(authOrigin)
        .setAudience("feature-flags-api")
        .setSubject(subject)
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(keyPair.privateKey);
    }

    const tokens = {
      owner: await issueToken(users.owner),
      member: await issueToken(users.member),
      secondOrganizationOwner: await issueToken(users.secondOrganizationOwner),
      outsider: await issueToken(users.outsider),
    };

    async function request(method, path, token, body) {
      const headers = {};
      if (token) headers.authorization = "Bearer " + token;
      if (body !== undefined) headers["content-type"] = "application/json";
      return fetch(apiOrigin + path, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    }

    const organizationA = organizationIds[0];
    const organizationB = organizationIds[1];
    const projectsPath = "/organizations/" + organizationA + "/projects";

    await t.test("requires a valid bearer principal and canonical organization membership", async () => {
      assert.equal((await request("GET", projectsPath)).status, 401);
      assert.equal(
        (await request("GET", projectsPath, tokens.outsider)).status,
        403,
      );
      assert.equal(
        (await request("GET", projectsPath, tokens.member)).status,
        200,
        "a canonical member may read projects",
      );
      assert.equal(
        (await request("POST", projectsPath, tokens.member, {
          name: "Member write",
          slug: "member-write",
        })).status,
        403,
        "a member may not create projects",
      );
    });

    let project;
    await t.test("projects expose create/list/get/update/archive with strict tenant and payload boundaries", async () => {
      const createResponse = await request("POST", projectsPath, tokens.owner, {
        name: "Billing",
        slug: "billing-" + randomUUID().slice(0, 8),
        description: "HTTP-managed project",
      });
      assert.equal(createResponse.status, 201);
      project = await createResponse.json();
      assert.equal(project.organizationId, organizationA);
      assert.equal(project.name, "Billing");

      const listResponse = await request("GET", projectsPath, tokens.member);
      assert.equal(listResponse.status, 200);
      assert.deepEqual((await listResponse.json()).map((row) => row.id), [
        project.id,
      ]);

      const getResponse = await request(
        "GET",
        projectsPath + "/" + project.id,
        tokens.owner,
      );
      assert.equal(getResponse.status, 200);
      assert.equal((await getResponse.json()).id, project.id);

      assert.equal(
        (await request(
          "GET",
          "/organizations/" + organizationB + "/projects/" + project.id,
          tokens.owner,
        )).status,
        404,
        "a user who is only a member in organization B cannot use that route to discover an organization A project",
      );

      assert.equal(
        (await request("POST", projectsPath, tokens.owner, {
          name: "Spoofed organization",
          slug: "spoofed-" + randomUUID().slice(0, 8),
          organizationId: organizationB,
        })).status,
        400,
        "create payloads must reject caller-supplied ownership IDs",
      );

      assert.equal(
        (await request("POST", projectsPath, tokens.owner, {
          name: "Duplicate slug",
          slug: project.slug,
        })).status,
        409,
      );

      assert.equal(
        (await request(
          "GET",
          projectsPath + "/not-a-uuid",
          tokens.owner,
        )).status,
        400,
      );

      assert.equal(
        (await request(
          "PATCH",
          projectsPath + "/" + project.id,
          tokens.owner,
          { organizationId: organizationB },
        )).status,
        400,
      );
      assert.equal(
        (await request(
          "PATCH",
          projectsPath + "/" + project.id,
          tokens.owner,
          {},
        )).status,
        400,
        "empty update payloads are rejected",
      );

      const updateResponse = await request(
        "PATCH",
        projectsPath + "/" + project.id,
        tokens.owner,
        { name: "Billing Platform", description: null },
      );
      assert.equal(updateResponse.status, 200);
      const updatedProject = await updateResponse.json();
      assert.equal(updatedProject.name, "Billing Platform");
      assert.equal(updatedProject.description, null);

      const memberUpdate = await request(
        "PATCH",
        projectsPath + "/" + project.id,
        tokens.member,
        { name: "Forbidden update" },
      );
      assert.equal(memberUpdate.status, 403);

      const archiveResponse = await request(
        "DELETE",
        projectsPath + "/" + project.id,
        tokens.owner,
      );
      assert.equal(archiveResponse.status, 200);
      const archivedProject = await archiveResponse.json();
      assert.ok(archivedProject.archivedAt);

      assert.equal(
        (await request(
          "GET",
          projectsPath + "/" + project.id,
          tokens.owner,
        )).status,
        404,
      );
      const repeatedArchive = await request(
        "DELETE",
        projectsPath + "/" + project.id,
        tokens.owner,
      );
      assert.equal(repeatedArchive.status, 200);
      assert.equal((await repeatedArchive.json()).id, project.id);
    });

    // Recreate a project for environment route coverage; the earlier project
    // remains archived and continues to reserve its slug.
    let activeProject;
    let environment;
    let secondEnvironment;
    await t.test("environments are nested beneath their authorized project and preserve role and archive rules", async () => {
      const createProjectResponse = await request(
        "POST",
        projectsPath,
        tokens.owner,
        {
          name: "Runtime",
          slug: "runtime-" + randomUUID().slice(0, 8),
        },
      );
      assert.equal(createProjectResponse.status, 201);
      activeProject = await createProjectResponse.json();

      const environmentsPath =
        projectsPath + "/" + activeProject.id + "/environments";

      const createResponse = await request(
        "POST",
        environmentsPath,
        tokens.owner,
        {
          name: "Development",
          key: "development",
          description: "HTTP-managed environment",
        },
      );
      assert.equal(createResponse.status, 201);
      environment = await createResponse.json();
      assert.equal(environment.projectId, activeProject.id);
      assert.equal(environment.key, "development");

      const secondResponse = await request(
        "POST",
        environmentsPath,
        tokens.owner,
        { name: "Staging", key: "staging" },
      );
      assert.equal(secondResponse.status, 201);
      secondEnvironment = await secondResponse.json();

      assert.equal(
        (await request(
          "POST",
          environmentsPath,
          tokens.owner,
          {
            name: "Spoofed parent",
            key: "spoofed-parent",
            projectId: project.id,
          },
        )).status,
        400,
        "create payloads cannot override the parent project",
      );

      assert.equal(
        (await request(
          "GET",
          environmentsPath,
          tokens.member,
        )).status,
        200,
        "organization members may read environments",
      );
      assert.equal(
        (await request(
          "GET",
          environmentsPath + "/" + environment.id,
          tokens.member,
        )).status,
        200,
      );
      assert.equal(
        (await request(
          "POST",
          environmentsPath,
          tokens.member,
          { name: "Member write", key: "member-write" },
        )).status,
        403,
      );
      assert.equal(
        (await request(
          "PATCH",
          environmentsPath + "/" + environment.id,
          tokens.member,
          { name: "Forbidden update" },
        )).status,
        403,
      );

      assert.equal(
        (await request(
          "GET",
          "/organizations/" + organizationB + "/projects/" +
            activeProject.id + "/environments/" + environment.id,
          tokens.owner,
        )).status,
        404,
        "an organization selector cannot change the project's tenant",
      );

      const updateResponse = await request(
        "PATCH",
        environmentsPath + "/" + environment.id,
        tokens.owner,
        { name: "Local Development", key: "local-development", description: null },
      );
      assert.equal(updateResponse.status, 200);
      const updatedEnvironment = await updateResponse.json();
      assert.equal(updatedEnvironment.name, "Local Development");
      assert.equal(updatedEnvironment.key, "local-development");
      assert.equal(updatedEnvironment.description, null);

      assert.equal(
        (await request(
          "PATCH",
          environmentsPath + "/" + environment.id,
          tokens.owner,
          {},
        )).status,
        400,
      );
      assert.equal(
        (await request(
          "PATCH",
          environmentsPath + "/" + environment.id,
          tokens.owner,
          { key: "staging" },
        )).status,
        409,
        "updates must preserve the per-project unique key constraint",
      );

      const archiveResponse = await request(
        "DELETE",
        environmentsPath + "/" + environment.id,
        tokens.owner,
      );
      assert.equal(archiveResponse.status, 200);
      assert.ok((await archiveResponse.json()).archivedAt);

      assert.equal(
        (await request(
          "GET",
          environmentsPath + "/" + environment.id,
          tokens.owner,
        )).status,
        404,
      );
      const repeatedArchive = await request(
        "DELETE",
        environmentsPath + "/" + environment.id,
        tokens.owner,
      );
      assert.equal(repeatedArchive.status, 200);
      assert.equal((await repeatedArchive.json()).id, environment.id);

      const archivedProjectResponse = await request(
        "DELETE",
        projectsPath + "/" + activeProject.id,
        tokens.owner,
      );
      assert.equal(archivedProjectResponse.status, 200);
      assert.ok((await archivedProjectResponse.json()).archivedAt);

      const archiveChildAfterParent = await request(
        "DELETE",
        environmentsPath + "/" + secondEnvironment.id,
        tokens.owner,
      );
      assert.equal(
        archiveChildAfterParent.status,
        200,
        "a child environment may still be archived after its parent is archived",
      );
      assert.ok((await archiveChildAfterParent.json()).archivedAt);
    });

    await t.test("foreign members cannot write in an organization where they hold only the member role", async () => {
      const response = await request(
        "POST",
        "/organizations/" + organizationB + "/projects",
        tokens.owner,
        {
          name: "Member write through alternate organization",
          slug: "alternate-member-" + randomUUID().slice(0, 8),
        },
      );
      assert.equal(response.status, 403);
    });
  } finally {
    if (app && prisma) {
      await prisma.auditEvent.deleteMany({
        where: { organizationId: { in: organizationIds } },
      });
      await prisma.environment.deleteMany({
        where: { project: { is: { organizationId: { in: organizationIds } } } },
      });
      await prisma.project.deleteMany({
        where: { organizationId: { in: organizationIds } },
      });
      await app.close();
    } else if (app) {
      await app.close();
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
    await new Promise((resolve) => jwksServer.close(resolve));
  }
});
