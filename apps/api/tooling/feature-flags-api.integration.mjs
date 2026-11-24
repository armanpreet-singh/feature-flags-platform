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
import { EvaluationEventStreamService } from "../dist/evaluation/evaluation-event-stream.service.js";

test("feature flag management HTTP routes enforce membership, role and project scope", async (t) => {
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
    kid: "feature-flags-api-test-key",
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
  const projectIds = [randomUUID(), randomUUID()];
  const environmentIds = [
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
  ];
  const users = {
    owner: randomUUID(),
    admin: randomUUID(),
    reader: randomUUID(),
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
        "Flags API Organization One",
        "flags-api-org-one-" + organizationIds[0],
        organizationIds[1],
        "Flags API Organization Two",
        "flags-api-org-two-" + organizationIds[1],
      ],
    );

    for (const [role, userId] of Object.entries(users)) {
      await pool.query(
        'INSERT INTO auth."user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES ($1, $2, $3, false, NOW(), NOW())',
        [
          userId,
          "Flags API " + role,
          "flags-api-" + role + "-" + userId + "@example.test",
        ],
      );
    }

    const memberships = [
      [users.owner, organizationIds[0], "owner"],
      [users.admin, organizationIds[0], "admin"],
      [users.reader, organizationIds[0], "member"],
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
      { logger: ["error"] },
    );
    await app.listen(0, "127.0.0.1");
    apiOrigin = await app.getUrl();
    prisma = app.get(PrismaService);
    const eventStreams = app.get(EvaluationEventStreamService);
    const initialStreamCount = eventStreams.activeConnectionCount;

    await prisma.project.createMany({
      data: [
        {
          id: projectIds[0],
          organizationId: organizationIds[0],
          name: "Flags Project One",
          slug: "flags-project-one-" + projectIds[0].slice(0, 8),
        },
        {
          id: projectIds[1],
          organizationId: organizationIds[1],
          name: "Flags Project Two",
          slug: "flags-project-two-" + projectIds[1].slice(0, 8),
        },
      ],
    });
    await prisma.environment.createMany({
      data: [
        {
          id: environmentIds[0],
          projectId: projectIds[0],
          name: "Development",
          key: "development",
        },
        {
          id: environmentIds[1],
          projectId: projectIds[0],
          name: "Production",
          key: "production",
        },
        {
          id: environmentIds[2],
          projectId: projectIds[0],
          name: "Archived",
          key: "archived",
          archivedAt: new Date(),
        },
        {
          id: environmentIds[3],
          projectId: projectIds[1],
          name: "Production",
          key: "production",
        },
      ],
    });

    async function issueToken(subject) {
      return new SignJWT({})
        .setProtectedHeader({ alg: "EdDSA", kid: "feature-flags-api-test-key" })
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
      reader: await issueToken(users.reader),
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
    async function approveConfiguration(path, token, body) {
      const submitted = await request("PATCH", path, token, body);
      if (submitted.status !== 202) return submitted;
      const approvalRequest = await submitted.json();
      const approver = token === tokens.owner ? tokens.admin : tokens.owner;
      const decision = await request(
        "POST",
        "/organizations/" + organizationIds[0] + "/approval-requests/" + approvalRequest.id + "/approve",
        approver,
      );
      if (decision.status !== 200) return decision;
      const result = await decision.json();
      return new Response(JSON.stringify(result.configuration), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    async function waitForStreamCount(expected) {
      for (let attempt = 0; attempt < 40; attempt += 1) {
        if (eventStreams.activeConnectionCount === expected) return;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      assert.equal(eventStreams.activeConnectionCount, expected);
    }

    const organizationA = organizationIds[0];
    const organizationB = organizationIds[1];
    const projectA = projectIds[0];
    const projectB = projectIds[1];
    const flagsPathA =
      "/organizations/" + organizationA + "/projects/" + projectA + "/flags";
    const flagsPathB =
      "/organizations/" + organizationB + "/projects/" + projectB + "/flags";

    await t.test("requires verified bearer identity and organization membership", async () => {
      assert.equal((await request("GET", flagsPathA)).status, 401);
      assert.equal(
        (await request("GET", flagsPathA, tokens.outsider)).status,
        403,
      );
      assert.equal(
        (await request("GET", flagsPathA, tokens.reader)).status,
        200,
      );
      assert.equal(
        (await request("POST", flagsPathA, tokens.reader, {
          key: "member-write",
          name: "Member write",
        })).status,
        403,
        "organization members may read flags but cannot create them",
      );
      assert.equal(
        (await request("PATCH", flagsPathA + "/" + randomUUID(), tokens.reader, {
          name: "Member cannot update",
        })).status,
        403,
        "organization members may not update flag metadata",
      );
      assert.equal(
        (await request(
          "PATCH",
          flagsPathA + "/" + randomUUID() + "/environments/" + environmentIds[0],
          tokens.reader,
          { enabled: true },
        )).status,
        403,
        "organization members may not change environment flag state",
      );
      assert.equal(
        (await request("DELETE", flagsPathA + "/" + randomUUID(), tokens.reader)).status,
        403,
        "organization members may not archive flags",
      );
    });

    let createdFlag;
    let secondProjectFlag;
    await t.test("owner creates a flag with safe configurations for active environments", async () => {
      const response = await request("POST", flagsPathA, tokens.owner, {
        key: "Checkout-Flow",
        name: "  Checkout flow  ",
        description: "  Controlled checkout experience  ",
      });
      assert.equal(response.status, 201);
      createdFlag = await response.json();
      assert.equal(createdFlag.projectId, projectA);
      assert.equal(createdFlag.key, "checkout-flow");
      assert.equal(createdFlag.name, "Checkout flow");
      assert.equal(
        createdFlag.description,
        "Controlled checkout experience",
      );
      assert.equal(createdFlag.archivedAt, null);
      assert.deepEqual(
        createdFlag.environmentConfigs.map((config) => config.environmentId),
        [environmentIds[0], environmentIds[1]].sort(),
      );
      assert.ok(
        createdFlag.environmentConfigs.every((config) => config.enabled === false),
        "every generated environment config must be disabled by default",
      );
      assert.ok(
        createdFlag.environmentConfigs.every(
          (config) => config.environment && config.environment.id === config.environmentId,
        ),
      );
      assert.ok(
        !createdFlag.environmentConfigs.some(
          (config) => config.environmentId === environmentIds[2],
        ),
        "archived environments must not receive a new config",
      );
    });

    await t.test("owner/admin update metadata without changing the immutable flag key", async () => {
      const memberUpdate = await request(
        "PATCH",
        flagsPathA + "/" + createdFlag.id,
        tokens.reader,
        { name: "Member update attempt" },
      );
      assert.equal(memberUpdate.status, 403);

      const adminUpdate = await request(
        "PATCH",
        flagsPathA + "/" + createdFlag.id,
        tokens.admin,
        { name: "  Checkout rollout  ", description: "  Admin-managed text  " },
      );
      assert.equal(adminUpdate.status, 200);
      const adminFlag = await adminUpdate.json();
      assert.equal(adminFlag.name, "Checkout rollout");
      assert.equal(adminFlag.description, "Admin-managed text");
      assert.equal(adminFlag.key, "checkout-flow");

      const ownerUpdate = await request(
        "PATCH",
        flagsPathA + "/" + createdFlag.id,
        tokens.owner,
        { name: "Checkout experience", description: null },
      );
      assert.equal(ownerUpdate.status, 200);
      const updatedFlag = await ownerUpdate.json();
      assert.equal(updatedFlag.name, "Checkout experience");
      assert.equal(updatedFlag.description, null);
      assert.equal(updatedFlag.key, "checkout-flow");

      assert.equal(
        (await request("PATCH", flagsPathA + "/" + createdFlag.id, tokens.owner, {})).status,
        400,
        "empty metadata updates are rejected",
      );
      assert.equal(
        (await request("PATCH", flagsPathA + "/" + createdFlag.id, tokens.owner, {
          key: "new-key",
        })).status,
        400,
        "flag keys remain immutable",
      );
      assert.equal(
        (await request("PATCH", flagsPathA + "/" + createdFlag.id, tokens.owner, {
          name: "   ",
        })).status,
        400,
      );
      assert.equal(
        (await request("PATCH", flagsPathA + "/" + createdFlag.id, tokens.owner, {
          name: "Forged project",
          projectId: projectB,
        })).status,
        400,
        "metadata payloads cannot override project ownership",
      );
      assert.equal(
        (await request("PATCH", flagsPathA + "/not-a-uuid", tokens.owner, {
          name: "Invalid route",
        })).status,
        400,
      );
      assert.equal(
        (await request("PATCH", flagsPathA + "/" + randomUUID(), tokens.owner, {
          name: "Missing flag",
        })).status,
        404,
      );
    });

    await t.test("member can list and read flags but cannot escape the project scope", async () => {
      const listResponse = await request("GET", flagsPathA, tokens.reader);
      assert.equal(listResponse.status, 200);
      const flags = await listResponse.json();
      assert.deepEqual(flags.map((flag) => flag.id), [createdFlag.id]);

      const detailResponse = await request(
        "GET",
        flagsPathA + "/" + createdFlag.id,
        tokens.reader,
      );
      assert.equal(detailResponse.status, 200);
      const detail = await detailResponse.json();
      assert.equal(detail.id, createdFlag.id);
      assert.equal(detail.environmentConfigs.length, 2);

      assert.equal(
        (await request(
          "GET",
          flagsPathA + "/not-a-uuid",
          tokens.reader,
        )).status,
        400,
      );
      assert.equal(
        (await request(
          "GET",
          flagsPathA + "/" + randomUUID(),
          tokens.reader,
        )).status,
        404,
      );
    });

    await t.test("owner/admin can toggle environment state and create configs for later environments", async () => {
      const configPath =
        flagsPathA + "/" + createdFlag.id + "/environments/" + environmentIds[0];

      assert.equal(
        (await request("PATCH", configPath, tokens.reader, { enabled: true })).status,
        403,
      );

      const enabledResponse = await approveConfiguration(configPath, tokens.owner, { enabled: true });
      assert.equal(enabledResponse.status, 200);
      const enabledConfig = await enabledResponse.json();
      assert.equal(enabledConfig.flagId, createdFlag.id);
      assert.equal(enabledConfig.environmentId, environmentIds[0]);
      assert.equal(enabledConfig.enabled, true);
      assert.equal(enabledConfig.rolloutPercentage, 100);
      assert.equal(enabledConfig.environment.id, environmentIds[0]);

      const percentageResponse = await approveConfiguration(configPath, tokens.admin, { rolloutPercentage: 53 });
      assert.equal(percentageResponse.status, 200);
      const percentageConfig = await percentageResponse.json();
      assert.equal(percentageConfig.enabled, true, "percentage-only updates preserve the enabled switch");
      assert.equal(percentageConfig.rolloutPercentage, 53);

      const targeting = {
        rules: [
          {
            conditions: [{ segment: "paid-customers" }],
            match: "all",
            value: true,
          },
        ],
        segments: [
          {
            key: "paid-customers",
            match: "all",
            conditions: [
              { attribute: "plan", operator: "equals", value: "pro" },
            ],
          },
        ],
      };
      const targetingResponse = await approveConfiguration(configPath, tokens.admin, { targeting });
      assert.equal(targetingResponse.status, 200);
      const targetingConfig = await targetingResponse.json();
      assert.deepEqual(targetingConfig.targeting, targeting);
      assert.equal(targetingConfig.enabled, true, "targeting-only updates preserve enabled");
      assert.equal(targetingConfig.rolloutPercentage, 53, "targeting-only updates preserve rollout");

      for (const invalid of [
        { rolloutPercentage: -1 },
        { rolloutPercentage: 101 },
        { rolloutPercentage: 53.5 },
        { rolloutPercentage: "53" },
        { rolloutPercentage: null },
        {
          targeting: {
            rules: [
              {
                conditions: [{ segment: "unknown-segment" }],
                match: "all",
                value: true,
              },
            ],
            segments: [],
          },
        },
        {
          targeting: {
            rules: [{ conditions: [], match: "all", value: true }],
            segments: [],
          },
        },
        { targeting: { rules: [], segments: [], extra: true } },
        {},
      ]) {
        assert.equal(
          (await request("PATCH", configPath, tokens.owner, invalid)).status,
          400,
          JSON.stringify(invalid),
        );
      }

      const disabledResponse = await approveConfiguration(configPath, tokens.admin, { enabled: false });
      assert.equal(disabledResponse.status, 200);
      const disabledConfig = await disabledResponse.json();
      assert.equal(disabledConfig.enabled, false);
      assert.equal(disabledConfig.rolloutPercentage, 53, "disabling preserves the allocation percentage");

      assert.equal(
        (await request(
          "PATCH",
          flagsPathA + "/" + createdFlag.id + "/environments/" + environmentIds[2],
          tokens.owner,
          { enabled: true },
        )).status,
        404,
        "archived environments cannot be configured",
      );
      assert.equal(
        (await request(
          "PATCH",
          flagsPathA + "/" + createdFlag.id + "/environments/" + environmentIds[3],
          tokens.owner,
          { enabled: true },
        )).status,
        404,
        "an environment from another project cannot be configured",
      );
      assert.equal(
        (await request(
          "PATCH",
          flagsPathA + "/" + randomUUID() + "/environments/" + environmentIds[0],
          tokens.owner,
          { enabled: true },
        )).status,
        404,
      );
      assert.equal(
        (await request(
          "PATCH",
          flagsPathA + "/" + createdFlag.id + "/environments/not-a-uuid",
          tokens.owner,
          { enabled: true },
        )).status,
        400,
      );
      assert.equal(
        (await request("PATCH", configPath, tokens.owner, { enabled: "true" })).status,
        400,
      );
      assert.equal(
        (await request("PATCH", configPath, tokens.owner, {
          enabled: true,
          environmentId: environmentIds[3],
        })).status,
        400,
        "configuration payloads cannot override environment ownership",
      );

      await prisma.environment.create({
        data: {
          id: environmentIds[4],
          projectId: projectA,
          name: "Quality assurance",
          key: "quality-assurance",
        },
      });
      const laterEnvironmentPath =
        flagsPathA + "/" + createdFlag.id + "/environments/" + environmentIds[4];
      const percentageOnlyResponse = await approveConfiguration(laterEnvironmentPath, tokens.owner, { rolloutPercentage: 25 });
      assert.equal(percentageOnlyResponse.status, 200);
      const percentageOnlyConfig = await percentageOnlyResponse.json();
      assert.equal(percentageOnlyConfig.enabled, false, "new percentage-only config stays disabled");
      assert.equal(percentageOnlyConfig.rolloutPercentage, 25);

      const laterEnvironmentResponse = await approveConfiguration(laterEnvironmentPath, tokens.owner, { enabled: true });
      assert.equal(laterEnvironmentResponse.status, 200);
      const laterConfig = await laterEnvironmentResponse.json();
      assert.equal(laterConfig.enabled, true);
      assert.equal(laterConfig.rolloutPercentage, 25);
      assert.equal(laterConfig.environment.id, environmentIds[4]);

      const refreshed = await request(
        "GET",
        flagsPathA + "/" + createdFlag.id,
        tokens.reader,
      );
      assert.equal(refreshed.status, 200);
      const refreshedFlag = await refreshed.json();
      assert.equal(refreshedFlag.environmentConfigs.length, 3);
      const laterEnvironmentConfig = refreshedFlag.environmentConfigs.find(
        (config) => config.environmentId === environmentIds[4],
      );
      assert.equal(laterEnvironmentConfig?.enabled, true);
      assert.equal(laterEnvironmentConfig?.rolloutPercentage, 25);
    });

    await t.test("owner/admin archive flags idempotently without deleting configuration or freeing the key", async () => {
      const createResponse = await request("POST", flagsPathA, tokens.owner, {
        key: "archive-lifecycle-target",
        name: "Archive lifecycle target",
      });
      assert.equal(createResponse.status, 201);
      const archiveTarget = await createResponse.json();
      const configCountBefore = await prisma.flagEnvironmentConfig.count({
        where: { flagId: archiveTarget.id },
      });
      assert.equal(configCountBefore, 3);

      assert.equal(
        (await request("DELETE", flagsPathA + "/not-a-uuid", tokens.owner)).status,
        400,
      );
      assert.equal(
        (await request("DELETE", flagsPathA + "/" + randomUUID(), tokens.owner)).status,
        404,
      );
      assert.equal(
        (await request("DELETE", flagsPathA + "/" + archiveTarget.id, tokens.reader)).status,
        403,
      );

      const archiveResponse = await request(
        "DELETE",
        flagsPathA + "/" + archiveTarget.id,
        tokens.admin,
      );
      assert.equal(archiveResponse.status, 200);
      const archived = await archiveResponse.json();
      assert.equal(archived.id, archiveTarget.id);
      assert.ok(archived.archivedAt);
      assert.equal(archived.environmentConfigs.length, configCountBefore);
      const firstArchivedAt = archived.archivedAt;

      const repeatedArchive = await request(
        "DELETE",
        flagsPathA + "/" + archiveTarget.id,
        tokens.owner,
      );
      assert.equal(repeatedArchive.status, 200);
      const repeatedArchived = await repeatedArchive.json();
      assert.equal(repeatedArchived.archivedAt, firstArchivedAt);

      assert.equal(
        (await request("GET", flagsPathA + "/" + archiveTarget.id, tokens.reader)).status,
        404,
      );
      assert.equal(
        (await request("PATCH", flagsPathA + "/" + archiveTarget.id, tokens.owner, {
          name: "Cannot update archived flag",
        })).status,
        404,
      );
      assert.equal(
        (await request(
          "PATCH",
          flagsPathA + "/" + archiveTarget.id + "/environments/" + environmentIds[0],
          tokens.owner,
          { enabled: true },
        )).status,
        404,
      );
      const listed = await request("GET", flagsPathA, tokens.reader);
      assert.equal(listed.status, 200);
      assert.ok(!(await listed.json()).some((flag) => flag.id === archiveTarget.id));
      assert.equal(
        (await request("POST", flagsPathA, tokens.owner, {
          key: "archive-lifecycle-target",
          name: "Attempt to reuse archived key",
        })).status,
        409,
        "archived keys remain reserved by the project-scoped unique constraint",
      );
      const retained = await prisma.featureFlag.findUnique({
        where: { id: archiveTarget.id },
      });
      assert.ok(retained?.archivedAt);
      assert.equal(
        await prisma.flagEnvironmentConfig.count({ where: { flagId: archiveTarget.id } }),
        configCountBefore,
        "archiving retains environment configuration rows",
      );
    });

    await t.test("create validates strict input and reports project-scoped key conflicts", async () => {
      assert.equal(
        (await request("POST", flagsPathA, tokens.owner, {
          key: "checkout-flow",
          name: "Duplicate",
        })).status,
        409,
      );
      assert.equal(
        (await request("POST", flagsPathA, tokens.owner, {
          key: "not_a_kebab_key",
          name: "Invalid key",
        })).status,
        400,
      );
      assert.equal(
        (await request("POST", flagsPathA, tokens.owner, {
          key: "forged-project",
          name: "Forged project",
          projectId: projectB,
        })).status,
        400,
        "payloads cannot override the route project",
      );
      assert.equal(
        (await request("POST", flagsPathA, tokens.owner, {
          key: "forged-config",
          name: "Forged config",
          enabled: true,
          environmentConfigs: [{ environmentId: environmentIds[3], enabled: true }],
        })).status,
        400,
        "create payloads cannot inject environment configuration or enabled state",
      );
      assert.equal(
        (await request(
          "POST",
          "/organizations/" + organizationA + "/projects/not-a-uuid/flags",
          tokens.owner,
          { key: "invalid-project", name: "Invalid project" },
        )).status,
        400,
      );
      assert.equal(
        (await request("POST", flagsPathA, tokens.owner, {
          key: "valid-key",
          name: "   ",
        })).status,
        400,
      );
    });

    await t.test("the same key is isolated by project and tenant selectors cannot substitute ownership", async () => {
      const crossTenantList = await request(
        "GET",
        "/organizations/" + organizationB + "/projects/" + projectA + "/flags",
        tokens.owner,
      );
      assert.equal(crossTenantList.status, 200);
      assert.deepEqual(
        await crossTenantList.json(),
        [],
        "a different organization membership cannot expose another tenant's flags",
      );
      assert.equal(
        (await request("POST",
          "/organizations/" + organizationB + "/projects/" + projectA + "/flags",
          tokens.secondOrganizationOwner,
          { key: "forbidden-cross-tenant", name: "Cross tenant" },
        )).status,
        404,
      );

      const secondProjectResponse = await request(
        "POST",
        flagsPathB,
        tokens.secondOrganizationOwner,
        { key: "checkout-flow", name: "Checkout flow in project two" },
      );
      assert.equal(secondProjectResponse.status, 201);
      secondProjectFlag = await secondProjectResponse.json();
      assert.equal(secondProjectFlag.key, createdFlag.key);
      assert.equal(secondProjectFlag.projectId, projectB);
      assert.equal(secondProjectFlag.environmentConfigs.length, 1);
      assert.equal(secondProjectFlag.environmentConfigs[0].enabled, false);
    });

    await t.test("archived parent projects are hidden from flag read routes", async () => {
      await prisma.project.update({
        where: { id: projectB },
        data: { archivedAt: new Date() },
      });
      assert.equal(
        (await request(
          "GET",
          flagsPathB + "/" + randomUUID(),
          tokens.secondOrganizationOwner,
        )).status,
        404,
      );
      const archivedList = await request(
        "GET",
        flagsPathB,
        tokens.secondOrganizationOwner,
      );
      assert.equal(archivedList.status, 200);
      assert.deepEqual(await archivedList.json(), []);

      assert.equal(
        (await request(
          "DELETE",
          flagsPathA + "/" + secondProjectFlag.id,
          tokens.owner,
        )).status,
        404,
        "a flag owned by another project/organization cannot be archived through this route",
      );
      const archiveAfterParent = await request(
        "DELETE",
        flagsPathB + "/" + secondProjectFlag.id,
        tokens.secondOrganizationOwner,
      );
      assert.equal(archiveAfterParent.status, 200);
      const archivedChild = await archiveAfterParent.json();
      assert.equal(archivedChild.id, secondProjectFlag.id);
      assert.ok(archivedChild.archivedAt, "child flags remain archivable after parent project archive");
    });

    await t.test("publishes refresh-only events after committed flag creation, environment configuration and archive", async () => {
      const credentialPath = (environmentId) =>
        "/organizations/" + organizationA + "/projects/" + projectA +
        "/environments/" + environmentId + "/evaluation-credentials";

      const developmentCredentialResponse = await request(
        "POST",
        credentialPath(environmentIds[0]),
        tokens.owner,
        { name: "LIVE-003 development subscriber" },
      );
      assert.equal(developmentCredentialResponse.status, 201);
      const developmentCredential = await developmentCredentialResponse.json();

      const productionCredentialResponse = await request(
        "POST",
        credentialPath(environmentIds[1]),
        tokens.owner,
        { name: "LIVE-003 production subscriber" },
      );
      assert.equal(productionCredentialResponse.status, 201);
      const productionCredential = await productionCredentialResponse.json();

      const sessions = [];
      async function connect(environmentCredential) {
        const controller = new AbortController();
        const response = await fetch(apiOrigin + "/evaluation/events", {
          headers: {
            accept: "text/event-stream",
            authorization: "Bearer " + environmentCredential.token,
          },
          signal: controller.signal,
        });
        assert.equal(response.status, 200);
        assert.ok(response.body);
        const session = {
          controller,
          reader: response.body.getReader(),
          pendingRead: undefined,
          buffer: "",
          decoder: new TextDecoder(),
        };
        const initial = await session.reader.read();
        assert.equal(initial.done, false);
        assert.equal(session.decoder.decode(initial.value), ": connected\n\n");
        sessions.push(session);
        return session;
      }
      async function expectRefresh(session) {
        const expected = 'event: evaluation.refresh\ndata: {"type":"evaluation.refresh","version":1}\n\n';
        for (;;) {
          const next = session.pendingRead
            ? await session.pendingRead
            : await session.reader.read();
          session.pendingRead = undefined;
          assert.equal(next.done, false, "the SSE session should remain open");
          session.buffer += session.decoder.decode(next.value, { stream: true });
          const boundary = session.buffer.indexOf("\n\n");
          if (boundary < 0) continue;
          const frame = session.buffer.slice(0, boundary + 2);
          session.buffer = session.buffer.slice(boundary + 2);
          if (frame.startsWith(":")) continue;
          assert.equal(frame, expected);
          return;
        }
      }
      async function expectNoRefreshWithin(session) {
        const pending = session.pendingRead ?? session.reader.read();
        session.pendingRead = pending;
        let timer;
        const outcome = await Promise.race([
          pending.then((next) => ({ kind: "frame", next })),
          new Promise((resolve) => {
            timer = setTimeout(() => resolve({ kind: "timeout" }), 60);
          }),
        ]);
        if (timer) clearTimeout(timer);
        assert.equal(outcome.kind, "timeout", "no refresh should be emitted for this mutation/scope");
      }

      try {
        const developmentStream = await connect(developmentCredential);
        const productionStream = await connect(productionCredential);

        const createResponse = await request("POST", flagsPathA, tokens.owner, {
          key: "live-refresh-target",
          name: "Live refresh target",
        });
        assert.equal(createResponse.status, 201);
        const refreshFlag = await createResponse.json();

        // Creating a flag initializes a disabled config in every active environment.
        await Promise.all([
          expectRefresh(developmentStream),
          expectRefresh(productionStream),
        ]);

        const metadataUpdate = await request(
          "PATCH",
          flagsPathA + "/" + refreshFlag.id,
          tokens.owner,
          { name: "Live refresh target metadata only" },
        );
        assert.equal(metadataUpdate.status, 200);
        await Promise.all([
          expectNoRefreshWithin(developmentStream),
          expectNoRefreshWithin(productionStream),
        ]);

        const developmentConfig = await approveConfiguration(
          flagsPathA + "/" + refreshFlag.id + "/environments/" + environmentIds[0],
          tokens.owner,
          { enabled: true },
        );
        assert.equal(developmentConfig.status, 200);
        await expectRefresh(developmentStream);
        await expectNoRefreshWithin(productionStream);

        const productionConfig = await approveConfiguration(
          flagsPathA + "/" + refreshFlag.id + "/environments/" + environmentIds[1],
          tokens.admin,
          { rolloutPercentage: 25 },
        );
        assert.equal(productionConfig.status, 200);
        await expectRefresh(productionStream);
        await expectNoRefreshWithin(developmentStream);

        const archiveResponse = await request(
          "DELETE",
          flagsPathA + "/" + refreshFlag.id,
          tokens.owner,
        );
        assert.equal(archiveResponse.status, 200);
        await Promise.all([
          expectRefresh(developmentStream),
          expectRefresh(productionStream),
        ]);
      } finally {
        for (const session of sessions) session.controller.abort();
        await waitForStreamCount(initialStreamCount);
      }
    });
  } finally {
    if (app && prisma) {
      await prisma.approvalRequest.deleteMany({
        where: { organizationId: { in: organizationIds } },
      });
      await prisma.auditEvent.deleteMany({
        where: { organizationId: { in: organizationIds } },
      });
      await prisma.evaluationCredential.deleteMany({
        where: { environmentId: { in: environmentIds } },
      });
      await prisma.flagEnvironmentConfig.deleteMany({
        where: { projectId: { in: projectIds } },
      });
      await prisma.featureFlag.deleteMany({
        where: { projectId: { in: projectIds } },
      });
      await prisma.environment.deleteMany({
        where: { projectId: { in: projectIds } },
      });
      await prisma.project.deleteMany({
        where: { id: { in: projectIds } },
      });
      await app.close();
    } else if (app) {
      await app.close();
    }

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
    await new Promise((resolve) => jwksServer.close(resolve));
  }
});
