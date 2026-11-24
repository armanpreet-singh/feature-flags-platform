import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import test from "node:test";
import "dotenv/config";

import { NestFactory } from "@nestjs/core";
import { FastifyAdapter } from "@nestjs/platform-fastify";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

import { AppModule } from "../dist/app.module.js";
import { PrismaService } from "../dist/prisma/prisma.service.js";

test("audit event API enforces admin permission, tenant scope, strict filters and keyset pagination", async (t) => {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString, "DATABASE_URL must target disposable PostgreSQL for this integration test");

  const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 5_000 });
  const keyPair = await generateKeyPair("EdDSA");
  const publicJwk = {
    ...(await exportJWK(keyPair.publicKey)),
    kid: "audit-api-test-key",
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
    admin: randomUUID(),
    member: randomUUID(),
    secondOrganizationOwner: randomUUID(),
    outsider: randomUUID(),
  };
  const userIds = Object.values(users);
  const eventIds = [
    "00000000-0000-4000-8000-000000000001",
    "00000000-0000-4000-8000-000000000002",
    "00000000-0000-4000-8000-000000000003",
    "00000000-0000-4000-8000-000000000004",
    "00000000-0000-4000-8000-000000000101",
  ];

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
        organizationIds[0], "Audit API One", "audit-api-one-" + organizationIds[0],
        organizationIds[1], "Audit API Two", "audit-api-two-" + organizationIds[1],
      ],
    );
    for (const [role, userId] of Object.entries(users)) {
      await pool.query(
        'INSERT INTO auth."user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES ($1, $2, $3, false, NOW(), NOW())',
        [userId, "Audit API " + role, "audit-api-" + role + "-" + userId + "@example.test"],
      );
    }
    const memberships = [
      [users.owner, organizationIds[0], "owner"],
      [users.admin, organizationIds[0], "admin"],
      [users.member, organizationIds[0], "member"],
      [users.owner, organizationIds[1], "member"],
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

    const projectA = await prisma.project.create({
      data: {
        organizationId: organizationIds[0],
        name: "Audit API Project A",
        slug: "audit-api-a-" + randomUUID().slice(0, 8),
      },
    });
    const environmentA = await prisma.environment.create({
      data: { projectId: projectA.id, name: "Development A", key: "development-a" },
    });
    const projectB = await prisma.project.create({
      data: {
        organizationId: organizationIds[1],
        name: "Audit API Project B",
        slug: "audit-api-b-" + randomUUID().slice(0, 8),
      },
    });
    const environmentB = await prisma.environment.create({
      data: { projectId: projectB.id, name: "Development B", key: "development-b" },
    });

    const eventRows = [
      {
        id: eventIds[0], organizationId: organizationIds[0], projectId: projectA.id,
        environmentId: environmentA.id, actorType: "user", actorId: users.owner,
        action: "evaluation_credential.issued", resourceType: "evaluation_credential",
        resourceId: "credential-a1", requestId: "req-a1",
        occurredAt: new Date("2026-03-01T10:00:00.000Z"),
        beforeState: null, afterState: { name: "CI credential", revokedAt: null },
        metadata: { source: "integration-test" },
      },
      {
        id: eventIds[1], organizationId: organizationIds[0], projectId: projectA.id,
        environmentId: environmentA.id, actorType: "user", actorId: users.member,
        action: "feature_flag.updated", resourceType: "feature_flag",
        resourceId: "flag-a2", requestId: "req-a2",
        occurredAt: new Date("2026-03-01T11:00:00.000Z"),
        beforeState: { name: "Old flag" }, afterState: { name: "New flag" },
        metadata: { changedFields: ["name"] },
      },
      {
        id: eventIds[2], organizationId: organizationIds[0], projectId: projectA.id,
        environmentId: environmentA.id, actorType: "service", actorId: "worker:rollout",
        action: "environment.updated", resourceType: "environment",
        resourceId: environmentA.id, requestId: "req-a3",
        occurredAt: new Date("2026-03-01T12:00:00.000Z"),
        beforeState: { key: "development-a" }, afterState: { key: "dev-a" },
        metadata: { changedFields: ["key"] },
      },
      {
        id: eventIds[3], organizationId: organizationIds[0], projectId: projectA.id,
        environmentId: null, actorType: "user", actorId: users.owner,
        action: "project.updated", resourceType: "project",
        resourceId: projectA.id, requestId: "req-a4",
        occurredAt: new Date("2026-03-01T12:00:00.000Z"),
        beforeState: { name: "Audit API Project A" }, afterState: { name: "Updated Project A" },
        metadata: { changedFields: ["name"] },
      },
      {
        id: eventIds[4], organizationId: organizationIds[1], projectId: projectB.id,
        environmentId: environmentB.id, actorType: "user", actorId: users.secondOrganizationOwner,
        action: "project.created", resourceType: "project",
        resourceId: projectB.id, requestId: "req-b1",
        occurredAt: new Date("2026-03-01T13:00:00.000Z"),
        beforeState: null, afterState: { name: "Audit API Project B" },
        metadata: {},
      },
    ];
    for (const event of eventRows) {
      const { beforeState, ...eventData } = event;
      await prisma.auditEvent.create({
        data: {
          ...eventData,
          ...(beforeState === null ? {} : { beforeState }),
        },
      });
    }

    async function issueToken(subject) {
      return new SignJWT({})
        .setProtectedHeader({ alg: "EdDSA", kid: "audit-api-test-key" })
        .setIssuer(authOrigin)
        .setAudience("feature-flags-api")
        .setSubject(subject)
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(keyPair.privateKey);
    }

    const tokens = {
      owner: await issueToken(users.owner),
      admin: await issueToken(users.admin),
      member: await issueToken(users.member),
      secondOrganizationOwner: await issueToken(users.secondOrganizationOwner),
      outsider: await issueToken(users.outsider),
    };

    async function request(path, token) {
      const headers = {};
      if (token) headers.authorization = "Bearer " + token;
      return fetch(apiOrigin + path, { method: "GET", headers });
    }
    function auditPath(organizationId, query = "") {
      return "/organizations/" + organizationId + "/audit-events" + query;
    }
    const orgA = organizationIds[0];
    const orgB = organizationIds[1];

    await t.test("requires a verified bearer identity and owner/admin audit permission", async () => {
      assert.equal((await request(auditPath(orgA))).status, 401);
      assert.equal((await request(auditPath(orgA), tokens.outsider)).status, 403);
      assert.equal((await request(auditPath(orgA), tokens.member)).status, 403);
      assert.equal((await request(auditPath(orgA), tokens.owner)).status, 200);
      assert.equal((await request(auditPath(orgA), tokens.admin)).status, 200);
      assert.equal(
        (await request(auditPath(orgB), tokens.owner)).status,
        403,
        "a member of another organization cannot select its audit history",
      );
    });

    await t.test("returns only the selected tenant and paginates in stable descending order", async () => {
      const firstResponse = await request(auditPath(orgA, "?limit=2"), tokens.owner);
      assert.equal(firstResponse.status, 200);
      const first = await firstResponse.json();
      assert.deepEqual(first.events.map((event) => event.id), [eventIds[3], eventIds[2]]);
      assert.equal(first.page.limit, 2);
      assert.equal(first.page.hasMore, true);
      assert.equal(first.page.nextCursor, eventIds[2]);
      assert.equal(Object.hasOwn(first.events[0], "organizationId"), false);
      assert.equal(first.events[0].actorId, users.owner);
      assert.deepEqual(first.events[0].afterState, { name: "Updated Project A" });

      const secondResponse = await request(
        auditPath(orgA, "?limit=2&cursor=" + first.page.nextCursor),
        tokens.owner,
      );
      assert.equal(secondResponse.status, 200);
      const second = await secondResponse.json();
      assert.deepEqual(second.events.map((event) => event.id), [eventIds[1], eventIds[0]]);
      assert.equal(second.page.hasMore, false);
      assert.equal(second.page.nextCursor, null);

      const tenantBResponse = await request(auditPath(orgB), tokens.secondOrganizationOwner);
      assert.equal(tenantBResponse.status, 200);
      const tenantB = await tenantBResponse.json();
      assert.deepEqual(tenantB.events.map((event) => event.id), [eventIds[4]]);
    });

    await t.test("applies project, environment, actor, action, resource and request filters within the tenant", async () => {
      const projectResult = await (await request(auditPath(orgA, "?projectId=" + projectA.id), tokens.admin)).json();
      assert.equal(projectResult.events.length, 4);

      const environmentResult = await (await request(auditPath(orgA, "?environmentId=" + environmentA.id), tokens.admin)).json();
      assert.deepEqual(environmentResult.events.map((event) => event.id), [eventIds[2], eventIds[1], eventIds[0]]);

      const actorResult = await (await request(auditPath(orgA, "?actorType=service&actorId=worker%3Arollout"), tokens.admin)).json();
      assert.deepEqual(actorResult.events.map((event) => event.id), [eventIds[2]]);

      const actionResult = await (await request(auditPath(orgA, "?action=feature_flag.updated"), tokens.admin)).json();
      assert.deepEqual(actionResult.events.map((event) => event.id), [eventIds[1]]);

      const resourceResult = await (await request(auditPath(orgA, "?resourceType=project&resourceId=" + projectA.id), tokens.admin)).json();
      assert.deepEqual(resourceResult.events.map((event) => event.id), [eventIds[3]]);

      const requestResult = await (await request(auditPath(orgA, "?requestId=req-a2"), tokens.admin)).json();
      assert.deepEqual(requestResult.events.map((event) => event.id), [eventIds[1]]);

      const timeResult = await (await request(
        auditPath(orgA, "?from=2026-03-01T11%3A00%3A00.000Z&to=2026-03-01T12%3A00%3A00.000Z"),
        tokens.admin,
      )).json();
      assert.deepEqual(timeResult.events.map((event) => event.id), [eventIds[1]]);

      const crossTenantProject = await (await request(auditPath(orgA, "?projectId=" + projectB.id), tokens.owner)).json();
      assert.deepEqual(crossTenantProject.events, [], "foreign project filters cannot retrieve foreign audit events");
    });

    await t.test("rejects malformed filters, unbounded page sizes and cursors outside the current scope", async () => {
      for (const query of [
        "?limit=101",
        "?limit=0",
        "?projectId=not-a-uuid",
        "?actorType=robot",
        "?action=FeatureFlag.Updated",
        "?resourceType=FeatureFlag",
        "?from=not-a-date",
        "?from=2026-03-02T00%3A00%3A00.000Z&to=2026-03-01T00%3A00%3A00.000Z",
        "?unsupported=true",
        "?cursor=not-a-uuid",
      ]) {
        assert.equal(
          (await request(auditPath(orgA, query), tokens.owner)).status,
          400,
          "query must be rejected: " + query,
        );
      }

      assert.equal(
        (await request(auditPath(orgA, "?cursor=" + eventIds[4]), tokens.owner)).status,
        400,
        "a cursor from another organization cannot be reused",
      );
      assert.equal(
        (await request(auditPath(orgA, "?action=project.created&cursor=" + eventIds[3]), tokens.owner)).status,
        400,
        "a cursor outside the active filter set cannot be reused",
      );
    });
  } finally {
    if (app && prisma) {
      await prisma.auditEvent.deleteMany({ where: { organizationId: { in: organizationIds } } });
      await prisma.environment.deleteMany({ where: { project: { is: { organizationId: { in: organizationIds } } } } });
      await prisma.project.deleteMany({ where: { organizationId: { in: organizationIds } } });
      await app.close();
    } else if (app) {
      await app.close();
    }
    await pool.query('DELETE FROM auth.member WHERE "userId" = ANY($1::text[])', [userIds]);
    await pool.query('DELETE FROM auth.organization WHERE "id" = ANY($1::text[])', [organizationIds]);
    await pool.query('DELETE FROM auth."user" WHERE "id" = ANY($1::text[])', [userIds]);
    await pool.end();
    await new Promise((resolve) => jwksServer.close(resolve));
  }
});
