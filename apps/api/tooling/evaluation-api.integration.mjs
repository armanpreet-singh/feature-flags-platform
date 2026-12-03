import assert from "node:assert/strict";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { Pool } from "pg";
import test from "node:test";
import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter } from "@nestjs/platform-fastify";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { AppModule } from "../dist/app.module.js";
import { AnalyticsAggregationService } from "../dist/analytics/analytics-aggregation.service.js";
import { PrismaService } from "../dist/prisma/prisma.service.js";
import { API_HTTP_BODY_LIMIT_BYTES } from "../dist/http/api-http-options.js";
import { EVALUATION_RATE_LIMIT_MAX_REQUESTS } from "../dist/evaluation/evaluation-rate-limiter.js";
import {
  ANALYTICS_INGESTION_RATE_LIMIT_MAX_REQUESTS,
  EVALUATION_STREAM_OPEN_RATE_LIMIT_MAX_REQUESTS,
  EVALUATION_CREDENTIAL_ISSUE_RATE_LIMIT,
} from "../dist/rate-limit/policies.js";
import { EvaluationEventStreamService } from "../dist/evaluation/evaluation-event-stream.service.js";
import { ExperimentReportingService } from "../dist/analytics/experiment-reporting.service.js";
import { invalidateExperimentReportCacheForEnvironment } from "../dist/analytics/analytics-read-cache.js";
import { assignExperimentVariant } from "../dist/experiments/experiment-assignment.js";
import { createFeatureFlagsClient, FeatureFlagsError } from "../../../packages/sdk/dist/index.js";

test("evaluation HTTP API enforces scoped credentials, request validation and revocation", async (t) => {
  const previousAnalyticsSecret = process.env.ANALYTICS_SUBJECT_HMAC_SECRET;
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString, "DATABASE_URL must target disposable PostgreSQL");
  const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 5000 });
  const keyPair = await generateKeyPair("EdDSA");
  const publicJwk = {
    ...(await exportJWK(keyPair.publicKey)),
    kid: "evaluation-api-test-key",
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

  const organizationId = randomUUID();
  const foreignOrganizationId = randomUUID();
  const ownerId = randomUUID();
  const adminId = randomUUID();
  const memberId = randomUUID();
  const foreignOwnerId = randomUUID();
  const projectId = randomUUID();
  const foreignProjectId = randomUUID();
  const environments = [randomUUID(), randomUUID()];
  const foreignEnvironmentId = randomUUID();
  const flagId = randomUUID();
  const experimentId = randomUUID();
  const experimentVariantIds = [randomUUID(), randomUUID()];
  let app;
  let prisma;

  try {
    await new Promise((resolve, reject) => {
      jwksServer.once("error", reject);
      jwksServer.listen(0, "127.0.0.1", resolve);
    });
    const address = jwksServer.address();
    assert.ok(address && typeof address === "object");
    const authOrigin = `http://127.0.0.1:${address.port}`;
    process.env.NODE_ENV = "test";
    process.env.AUTH_JWT_ISSUER = authOrigin;
    process.env.AUTH_JWT_AUDIENCE = "feature-flags-api";
    process.env.AUTH_JWKS_URL = authOrigin + "/api/auth/jwks";
    process.env.ANALYTICS_SUBJECT_HMAC_SECRET = "analytics-subject-hmac-secret-for-ci-only-0001";

    await pool.query(
      'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW()), ($4, $5, $6, NOW())',
      [
        organizationId, "Evaluation API", "evaluation-api-" + organizationId,
        foreignOrganizationId, "Foreign Evaluation API", "foreign-evaluation-api-" + foreignOrganizationId,
      ],
    );
    for (const [id, name] of [
      [ownerId, "Owner"],
      [adminId, "Admin"],
      [memberId, "Member"],
      [foreignOwnerId, "Foreign owner"],
    ]) {
      await pool.query(
        'INSERT INTO auth."user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES ($1, $2, $3, false, NOW(), NOW())',
        [id, name, id + "@example.test"],
      );
    }
    await pool.query(
      'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") VALUES ($1, $2, $3, $4, NOW()), ($5, $6, $7, $8, NOW()), ($9, $10, $11, $12, NOW()), ($13, $14, $15, $16, NOW())',
      [
        randomUUID(), organizationId, ownerId, "owner",
        randomUUID(), organizationId, memberId, "member",
        randomUUID(), organizationId, adminId, "admin",
        randomUUID(), foreignOrganizationId, foreignOwnerId, "owner",
      ],
    );
    await pool.query(
      "INSERT INTO public.project (id, organization_id, name, slug, created_at, updated_at) VALUES ($1, $2, 'Evaluation API', $3, NOW(), NOW())",
      [projectId, organizationId, "evaluation-api-" + projectId],
    );
    await pool.query(
      "INSERT INTO public.environment (id, project_id, name, key, created_at, updated_at) VALUES ($1, $3, 'Development', 'development', NOW(), NOW()), ($2, $3, 'Production', 'production', NOW(), NOW())",
      [environments[0], environments[1], projectId],
    );
    await pool.query(
      "INSERT INTO public.project (id, organization_id, name, slug, created_at, updated_at) VALUES ($1, $2, 'Foreign Evaluation API', $3, NOW(), NOW())",
      [foreignProjectId, foreignOrganizationId, "foreign-evaluation-api-" + foreignProjectId],
    );
    await pool.query(
      "INSERT INTO public.environment (id, project_id, name, key, created_at, updated_at) VALUES ($1, $2, 'Foreign Development', 'foreign-development', NOW(), NOW())",
      [foreignEnvironmentId, foreignProjectId],
    );
    await pool.query(
      "INSERT INTO public.feature_flag (id, project_id, key, name, created_at, updated_at) VALUES ($1, $2, 'checkout-v2', 'Checkout v2', NOW(), NOW())",
      [flagId, projectId],
    );
    await pool.query(
      "INSERT INTO public.flag_environment_config (id, project_id, flag_id, environment_id, enabled, created_at, updated_at) VALUES ($1, $2, $3, $4, true, NOW(), NOW()), ($5, $2, $3, $6, false, NOW(), NOW())",
      [randomUUID(), projectId, flagId, environments[0], randomUUID(), environments[1]],
    );
    await pool.query(
      "INSERT INTO public.experiment (id, project_id, flag_id, key, name, status, created_at, updated_at) VALUES ($1, $2, $3, 'checkout-ab', 'Checkout experiment', 'running', NOW(), NOW())",
      [experimentId, projectId, flagId],
    );
    await pool.query(
      "INSERT INTO public.experiment_variant (id, experiment_id, key, name, is_control, allocation_weight, created_at, updated_at) VALUES ($1, $3, 'control', 'Control', true, 5000, NOW(), NOW()), ($2, $3, 'treatment', 'Treatment', false, 5000, NOW(), NOW())",
      [experimentVariantIds[0], experimentVariantIds[1], experimentId],
    );

    app = await NestFactory.create(AppModule, new FastifyAdapter({ logger: false, bodyLimit: API_HTTP_BODY_LIMIT_BYTES }), { logger: false });
    await app.listen(0, "127.0.0.1");
    const apiOrigin = await app.getUrl();
    prisma = app.get(PrismaService);
    const eventStreams = app.get(EvaluationEventStreamService);

    async function managementToken(subject) {
      return new SignJWT({})
        .setProtectedHeader({ alg: "EdDSA", kid: "evaluation-api-test-key" })
        .setIssuer(authOrigin)
        .setAudience("feature-flags-api")
        .setSubject(subject)
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(keyPair.privateKey);
    }
    const ownerToken = await managementToken(ownerId);
    const adminToken = await managementToken(adminId);
    const memberToken = await managementToken(memberId);
    const foreignOwnerToken = await managementToken(foreignOwnerId);
    const scopedCredentialPath = (tenantId, targetProjectId, environmentId) =>
      `/organizations/${tenantId}/projects/${targetProjectId}/environments/${environmentId}/evaluation-credentials`;
    const credentialPath = (environmentId) =>
      scopedCredentialPath(organizationId, projectId, environmentId);
    const foreignCredentialPath = scopedCredentialPath(
      foreignOrganizationId,
      foreignProjectId,
      foreignEnvironmentId,
    );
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
    async function applyApprovedConfiguration(body) {
      const configPath = "/organizations/" + organizationId + "/projects/" + projectId +
        "/flags/" + flagId + "/environments/" + environments[0];
      const submitted = await request("PATCH", configPath, ownerToken, body);
      assert.equal(submitted.status, 202);
      const approval = await submitted.json();
      const approved = await request(
        "POST",
        "/organizations/" + organizationId + "/approval-requests/" + approval.id + "/approve",
        adminToken,
      );
      assert.equal(approved.status, 200);
      return approved;
    }

    async function waitForStreamCount(expected) {
      for (let attempt = 0; attempt < 40; attempt += 1) {
        if (eventStreams.activeConnectionCount === expected) return;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      assert.equal(eventStreams.activeConnectionCount, expected);
    }

    await t.test("credential issuance requires an owner/admin in the selected organization", async () => {
      assert.equal((await request("POST", credentialPath(environments[0]), undefined, { name: "SDK" })).status, 401);
      assert.equal((await request("POST", credentialPath(environments[0]), memberToken, { name: "SDK" })).status, 403);
      assert.equal((await request("POST", credentialPath(environments[0]), foreignOwnerToken, { name: "SDK" })).status, 403);
    });

    let developmentCredential;
    let productionCredential;
    let foreignCredential;
    await t.test("issues environment-specific tokens once and stores only their hashes", async () => {
      const dev = await request("POST", credentialPath(environments[0]), ownerToken, { name: "Development SDK" });
      assert.equal(dev.status, 201);
      assert.equal(dev.headers.get("cache-control"), "no-store");
      developmentCredential = await dev.json();
      assert.match(developmentCredential.token, /^ff_eval_[A-Za-z0-9_-]{43}$/);
      assert.equal(developmentCredential.environmentId, environments[0]);

      const prod = await request("POST", credentialPath(environments[1]), ownerToken, { name: "Production SDK" });
      assert.equal(prod.status, 201);
      assert.equal(prod.headers.get("cache-control"), "no-store");
      productionCredential = await prod.json();
      assert.equal(productionCredential.environmentId, environments[1]);

      const stored = await pool.query(
        "SELECT token_hash FROM public.evaluation_credential WHERE id = ANY($1::uuid[])",
        [[developmentCredential.id, productionCredential.id]],
      );
      const hashes = stored.rows.map(row => row.token_hash);
      assert.ok(hashes.includes(createHash("sha256").update(developmentCredential.token).digest("hex")));
      assert.ok(hashes.includes(createHash("sha256").update(productionCredential.token).digest("hex")));
      assert.equal(hashes.includes(developmentCredential.token), false);
      assert.equal(hashes.includes(productionCredential.token), false);
    });

    await t.test("rejects oversized and malformed JSON without reflecting request contents", async () => {
      const marker = "sec004-sensitive-request-marker";
      const oversized = JSON.stringify({
        marker,
        padding: "x".repeat(API_HTTP_BODY_LIMIT_BYTES),
      });
      const oversizedResponse = await fetch(apiOrigin + "/evaluation", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + developmentCredential.token,
        },
        body: oversized,
      });
      assert.equal(oversizedResponse.status, 413);
      const oversizedResponseBody = await oversizedResponse.text();
      assert.equal(oversizedResponseBody.includes(marker), false);
      assert.equal(oversizedResponseBody.includes(developmentCredential.token), false);

      const malformedResponse = await fetch(apiOrigin + "/evaluation", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + developmentCredential.token,
        },
        body: JSON.stringify({ marker }).slice(0, -1),
      });
      assert.equal(malformedResponse.status, 400);
      const malformedResponseBody = await malformedResponse.text();
      assert.equal(malformedResponseBody.includes(marker), false);
      assert.equal(malformedResponseBody.includes(developmentCredential.token), false);
    });

    await t.test("credential management binds organization, project and environment IDs together", async () => {
      const validForeign = await request("POST", foreignCredentialPath, foreignOwnerToken, {
        name: "Foreign tenant SDK",
      });
      assert.equal(validForeign.status, 201);
      foreignCredential = await validForeign.json();
      assert.equal(foreignCredential.environmentId, foreignEnvironmentId);

      assert.equal(
        (await request(
          "POST",
          scopedCredentialPath(organizationId, foreignProjectId, foreignEnvironmentId),
          ownerToken,
          { name: "Cross-tenant issue from tenant A" },
        )).status,
        404,
        "an authorized tenant A user cannot issue against a tenant B project/environment",
      );
      assert.equal(
        (await request(
          "POST",
          scopedCredentialPath(foreignOrganizationId, projectId, environments[0]),
          foreignOwnerToken,
          { name: "Cross-tenant issue from tenant B" },
        )).status,
        404,
        "an authorized tenant B user cannot issue against a tenant A project/environment",
      );
      assert.equal(
        (await request(
          "DELETE",
          scopedCredentialPath(foreignOrganizationId, projectId, environments[0]) + "/" + developmentCredential.id,
          foreignOwnerToken,
        )).status,
        404,
        "a tenant B owner cannot revoke a tenant A credential by substituting its identifiers",
      );
      assert.equal(
        (await request(
          "DELETE",
          scopedCredentialPath(organizationId, foreignProjectId, foreignEnvironmentId) + "/" + foreignCredential.id,
          ownerToken,
        )).status,
        404,
        "a tenant A owner cannot revoke a tenant B credential by substituting its identifiers",
      );

      const stillActive = await prisma.evaluationCredential.findMany({
        where: { id: { in: [developmentCredential.id, foreignCredential.id] } },
        select: { id: true, revokedAt: true },
      });
      assert.equal(stillActive.length, 2);
      assert.ok(stillActive.every((item) => item.revokedAt === null));
    });

    await t.test("credential issuance is throttled per verified management principal", async () => {
      // adminToken has not issued credentials elsewhere in this test suite.
      for (let index = 0; index < EVALUATION_CREDENTIAL_ISSUE_RATE_LIMIT.maxRequests; index += 1) {
        const issued = await request("POST", credentialPath(environments[0]), adminToken, {
          name: "Rate-limited admin SDK " + index,
        });
        assert.equal(issued.status, 201);
      }
      const limited = await request("POST", credentialPath(environments[0]), adminToken, {
        name: "Excess admin SDK",
      });
      assert.equal(limited.status, 429);
      const retryAfter = Number(limited.headers.get("retry-after"));
      assert.ok(Number.isInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 600);
    });

    await t.test("credential alone determines environment scope; management JWT is not interchangeable", async () => {
      const body = {
        flagKey: "checkout-v2",
        context: { userId: "evaluation-test-user", attributes: { plan: "pro" } },
      };
      assert.equal((await request("POST", "/evaluation", undefined, body)).status, 401);
      assert.equal((await request("POST", "/evaluation", ownerToken, body)).status, 401);

      const dev = await request("POST", "/evaluation", developmentCredential.token, body);
      assert.equal(dev.status, 200);
      assert.deepEqual(await dev.json(), { flagKey: "checkout-v2", value: true, reason: "CONFIGURED" });

      const prod = await request("POST", "/evaluation", productionCredential.token, body);
      assert.equal(prod.status, 200);
      assert.deepEqual(await prod.json(), { flagKey: "checkout-v2", value: false, reason: "CONFIGURED" });
    });

    await t.test("SSE stream authenticates with only the environment evaluation credential", async () => {
      const streamUrl = apiOrigin + "/evaluation/events";
      const noCredential = await fetch(streamUrl, {
        headers: { accept: "text/event-stream" },
      });
      assert.equal(noCredential.status, 401);

      const managementJwt = await fetch(streamUrl, {
        headers: { accept: "text/event-stream", authorization: "Bearer " + ownerToken },
      });
      assert.equal(managementJwt.status, 401);

      const querySelector = await fetch(
        streamUrl + "?environmentId=" + environments[1],
        {
          headers: {
            accept: "text/event-stream",
            authorization: "Bearer " + developmentCredential.token,
          },
        },
      );
      assert.equal(querySelector.status, 400);

      const wrongAccept = await fetch(streamUrl, {
        headers: {
          accept: "application/json",
          authorization: "Bearer " + developmentCredential.token,
        },
      });
      assert.equal(wrongAccept.status, 406);
    });

    await t.test("SSE stream sets headers, publishes refreshes and enforces bounded per-credential capacity", async () => {
      const sessions = [];
      try {
        for (let index = 0; index < 5; index += 1) {
          const controller = new AbortController();
          const response = await fetch(apiOrigin + "/evaluation/events", {
            headers: {
              accept: "text/event-stream",
              authorization: "Bearer " + developmentCredential.token,
            },
            signal: controller.signal,
          });
          assert.equal(response.status, 200);
          assert.equal(response.headers.get("content-type"), "text/event-stream; charset=utf-8");
          assert.equal(response.headers.get("cache-control"), "no-cache, no-transform");
          assert.equal(response.headers.get("x-accel-buffering"), "no");
          assert.ok(response.body);

          const reader = response.body.getReader();
          const firstChunk = await reader.read();
          assert.equal(new TextDecoder().decode(firstChunk.value), ": connected\n\n");
          sessions.push({ controller, reader });
        }

        assert.equal(eventStreams.publishRefresh(environments[0]), 5);
        for (const session of sessions) {
          const refresh = await session.reader.read();
          assert.equal(
            new TextDecoder().decode(refresh.value),
            'event: evaluation.refresh\ndata: {"type":"evaluation.refresh","version":1}\n\n',
          );
        }

        const limited = await fetch(apiOrigin + "/evaluation/events", {
          headers: {
            accept: "text/event-stream",
            authorization: "Bearer " + developmentCredential.token,
          },
        });
        assert.equal(limited.status, 429);
      } finally {
        for (const session of sessions) session.controller.abort();
        await waitForStreamCount(0);
      }

      const reopenedController = new AbortController();
      const reopened = await fetch(apiOrigin + "/evaluation/events", {
        headers: {
          accept: "text/event-stream",
          authorization: "Bearer " + developmentCredential.token,
        },
        signal: reopenedController.signal,
      });
      assert.equal(reopened.status, 200);
      reopenedController.abort();
      await waitForStreamCount(0);
    });

    await t.test("SSE reconnect attempts are throttled independently of concurrent-stream capacity", async () => {
      for (let index = 0; index < EVALUATION_STREAM_OPEN_RATE_LIMIT_MAX_REQUESTS; index += 1) {
        const controller = new AbortController();
        const response = await fetch(apiOrigin + "/evaluation/events", {
          headers: {
            accept: "text/event-stream",
            authorization: "Bearer " + foreignCredential.token,
          },
          signal: controller.signal,
        });
        assert.equal(response.status, 200, "stream attempt " + (index + 1));
        const reader = response.body.getReader();
        await reader.read();
        controller.abort();
        await waitForStreamCount(0);
      }
      const limited = await fetch(apiOrigin + "/evaluation/events", {
        headers: {
          accept: "text/event-stream",
          authorization: "Bearer " + foreignCredential.token,
        },
      });
      assert.equal(limited.status, 429);
      const retryAfter = Number(limited.headers.get("retry-after"));
      assert.ok(Number.isInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 60);
    });

    await t.test("a revoked evaluation credential closes its existing SSE stream on revalidation", async () => {
      const issued = await request("POST", credentialPath(environments[0]), ownerToken, {
        name: "SSE revocation integration",
      });
      assert.equal(issued.status, 201);
      const streamCredential = await issued.json();
      const controller = new AbortController();
      const response = await fetch(apiOrigin + "/evaluation/events", {
        headers: {
          accept: "text/event-stream",
          authorization: "Bearer " + streamCredential.token,
        },
        signal: controller.signal,
      });
      assert.equal(response.status, 200);
      assert.ok(response.body);
      const reader = response.body.getReader();
      assert.equal(new TextDecoder().decode((await reader.read()).value), ": connected\n\n");

      const revoked = await request(
        "DELETE",
        credentialPath(environments[0]) + "/" + streamCredential.id,
        ownerToken,
      );
      assert.equal(revoked.status, 200);

      await eventStreams.revalidateConnections();
      const ended = await reader.read();
      assert.equal(ended.done, true);
      controller.abort();
    });

    await t.test("returns stable Boolean responses for repeated requests and different unused contexts", async () => {
      const first = await request("POST", "/evaluation", developmentCredential.token, {
        flagKey: "checkout-v2",
        context: { userId: "stable-user", attributes: { plan: "pro" } },
      });
      assert.equal(first.status, 200);
      const firstResult = await first.json();

      const repeated = await request("POST", "/evaluation", developmentCredential.token, {
        flagKey: "checkout-v2",
        context: { userId: "stable-user", attributes: { plan: "pro" } },
      });
      assert.equal(repeated.status, 200);
      assert.deepEqual(await repeated.json(), firstResult);

      const anotherContext = await request("POST", "/evaluation", developmentCredential.token, {
        flagKey: "checkout-v2",
        context: { userId: "another-user", attributes: { plan: "free" } },
      });
      assert.equal(anotherContext.status, 200);
      assert.deepEqual(await anotherContext.json(), firstResult);
    });


    await t.test("applies environment targeting before rollout and preserves the disabled override", async () => {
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
      await pool.query(
        "UPDATE public.flag_environment_config SET enabled = true, rollout_percentage = 0, targeting = $3::jsonb WHERE flag_id = $1 AND environment_id = $2",
        [flagId, environments[0], JSON.stringify(targeting)],
      );

      const targeted = await request("POST", "/evaluation", developmentCredential.token, {
        flagKey: "checkout-v2",
        context: { userId: "targeted-user", attributes: { plan: "pro" } },
      });
      assert.equal(targeted.status, 200);
      assert.deepEqual(await targeted.json(), {
        flagKey: "checkout-v2",
        value: true,
        reason: "TARGETING",
      });

      const unmatched = await request("POST", "/evaluation", developmentCredential.token, {
        flagKey: "checkout-v2",
        context: { userId: "unmatched-user", attributes: { plan: "free" } },
      });
      assert.equal(unmatched.status, 200);
      assert.deepEqual(await unmatched.json(), {
        flagKey: "checkout-v2",
        value: false,
        reason: "ROLLOUT",
      });

      await pool.query(
        "UPDATE public.flag_environment_config SET enabled = false WHERE flag_id = $1 AND environment_id = $2",
        [flagId, environments[0]],
      );
      const disabled = await request("POST", "/evaluation", developmentCredential.token, {
        flagKey: "checkout-v2",
        context: { userId: "targeted-user", attributes: { plan: "pro" } },
      });
      assert.equal(disabled.status, 200);
      assert.deepEqual(await disabled.json(), {
        flagKey: "checkout-v2",
        value: false,
        reason: "CONFIGURED",
      });
    });

    await t.test("SDK refresh subscriptions catch up after reconnect, invalidate live state and fail closed after credential revocation", async () => {
      const sdkCredentialResponse = await request(
        "POST",
        credentialPath(environments[0]),
        ownerToken,
        { name: "LIVE-005 SDK end-to-end test" },
      );
      assert.equal(sdkCredentialResponse.status, 201);
      const sdkCredential = await sdkCredentialResponse.json();

      const originalFetch = globalThis.fetch;
      let rejectInitialConnection;
      const initialConnection = new Promise((_, reject) => {
        rejectInitialConnection = reject;
      });
      let initialConnectionSettled = false;
      let streamAttempts = 0;
      const baselineConnectionCount = eventStreams.activeConnectionCount;
      globalThis.fetch = async (input, init) => {
        const target = typeof input === "string" ? input : input?.url;
        if (target === apiOrigin + "/evaluation/events") {
          streamAttempts += 1;
          if (streamAttempts === 1) return initialConnection;
        }
        return originalFetch(input, init);
      };

      const sdk = createFeatureFlagsClient({
        apiUrl: apiOrigin,
        credential: sdkCredential.token,
      });
      const context = { userId: "live-005-sdk-user" };
      const refreshResults = [];
      const terminalErrors = [];
      const subscription = sdk.subscribeToRefresh(() => {
        refreshResults.push(
          sdk.evaluateBoolean("checkout-v2", context, true).then(
            (value) => ({ value }),
            (error) => ({ error }),
          ),
        );
      }, {
        onError: (error) => terminalErrors.push(error),
      });

      async function waitFor(predicate, message) {
        for (let attempt = 0; attempt < 600; attempt += 1) {
          if (predicate()) return;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        assert.ok(predicate(), message);
      }
      async function refreshResult(index) {
        await waitFor(() => refreshResults.length > index, "the SDK should invoke the refresh callback");
        return refreshResults[index];
      }

      try {
        const reset = await applyApprovedConfiguration({
          enabled: false,
          rolloutPercentage: 100,
          targeting: { rules: [], segments: [] },
        });
        assert.equal(reset.status, 200);
        assert.equal(
          await sdk.evaluateBoolean("checkout-v2", context, true),
          false,
          "the initial evaluation should establish a cached disabled value",
        );

        await waitFor(() => streamAttempts === 1, "the first SDK stream connection should be attempted");

        // The event is deliberately missed: fail the first transport attempt while
        // the config changes, then let the SDK reconnect and catch up by re-evaluating.
        const enabled = await applyApprovedConfiguration({ enabled: true });
        assert.equal(enabled.status, 200);
        initialConnectionSettled = true;
        rejectInitialConnection(new TypeError("simulated transient stream interruption"));

        const caughtUp = await refreshResult(0);
        assert.deepEqual(caughtUp, { value: true });
        await waitFor(
          () => eventStreams.activeConnectionCount === baselineConnectionCount + 1,
          "the SDK should hold one authenticated SSE connection after reconnect",
        );

        const disabled = await applyApprovedConfiguration({ enabled: false });
        assert.equal(disabled.status, 200);
        const liveRefresh = await refreshResult(1);
        assert.deepEqual(liveRefresh, { value: false });

        const revoked = await request(
          "DELETE",
          credentialPath(environments[0]) + "/" + sdkCredential.id,
          ownerToken,
        );
        assert.equal(revoked.status, 200);
        assert.deepEqual(await revoked.json(), { revoked: true });
        await eventStreams.revalidateConnections();

        await waitFor(
          () => subscription.closed && terminalErrors.length === 1,
          "the SDK should stop reconnecting after the server rejects the revoked credential",
        );
        await waitFor(() => streamAttempts >= 3, "the SDK should retry the closed stream and receive HTTP 401");
        assert.ok(terminalErrors[0] instanceof FeatureFlagsError);
        assert.equal(terminalErrors[0].code, "AUTHENTICATION");
        assert.equal(terminalErrors[0].status, 401);
        assert.equal(terminalErrors[0].message.includes(sdkCredential.token), false);

        await assert.rejects(
          sdk.evaluateBoolean("checkout-v2", context, true),
          (error) =>
            error instanceof FeatureFlagsError &&
            error.code === "AUTHENTICATION" &&
            error.status === 401,
          "a revoked client must not keep returning its previously cached evaluation",
        );
        await waitFor(
          () => eventStreams.activeConnectionCount === baselineConnectionCount,
          "the revoked SSE stream should be removed from the server registry",
        );
      } finally {
        if (!initialConnectionSettled) {
          initialConnectionSettled = true;
          rejectInitialConnection(new TypeError("test cleanup closed the pending stream attempt"));
        }
        subscription.close();
        globalThis.fetch = originalFetch;
        await waitFor(
          () => eventStreams.activeConnectionCount === baselineConnectionCount,
          "the integration test must release its SSE connection",
        );
      }
    });

    await t.test("analytics ingestion is environment-authenticated, privacy-minimized and idempotent", async () => {
      const evaluationEventId = randomUUID();
      const exposureEventId = randomUUID();
      const occurredAt = "2026-11-23T12:00:00.123Z";
      const subjectKey = "analytics-test-subject-123";
      const subjectSecret = process.env.ANALYTICS_SUBJECT_HMAC_SECRET;
      assert.ok(subjectSecret);
      const digestFor = (environmentId) =>
        createHmac("sha256", subjectSecret)
          .update("feature-flags:analytics-subject:v1\0", "utf8")
          .update(environmentId, "utf8")
          .update("\0", "utf8")
          .update(subjectKey, "utf8")
          .digest("hex");

      const evaluationEvent = {
        schemaVersion: 1,
        eventId: evaluationEventId,
        occurredAt,
        flagKey: "checkout-v2",
        type: "feature_flag.evaluated",
        value: true,
        reason: "CONFIGURED",
        subjectKey,
      };
      const exposureEvent = {
        schemaVersion: 1,
        eventId: exposureEventId,
        occurredAt: "2026-11-23T12:00:01.123Z",
        flagKey: "checkout-v2",
        type: "feature_flag.exposed",
        evaluationEventId,
        subjectKey,
      };
      const batch = { events: [evaluationEvent, exposureEvent] };

      assert.equal((await request("POST", "/analytics/events", undefined, batch)).status, 401);
      assert.equal((await request("POST", "/analytics/events", ownerToken, batch)).status, 401);

      for (const invalid of [
        { ...evaluationEvent, userId: "raw-user-id" },
        { ...evaluationEvent, environmentId: environments[1] },
        { ...evaluationEvent, subjectId: "a".repeat(64) },
        { ...evaluationEvent, credential: "ff_eval_secret" },
      ]) {
        assert.equal((await request("POST", "/analytics/events", developmentCredential.token, {
          events: [invalid],
        })).status, 400);
      }

      const accepted = await request("POST", "/analytics/events", developmentCredential.token, batch);
      assert.equal(accepted.status, 202);
      assert.deepEqual(await accepted.json(), { accepted: 2, duplicates: 0 });

      const stored = await pool.query(
        "SELECT event_id, event_type, subject_id, source_evaluation_event_id, payload FROM public.analytics_event WHERE environment_id = $1 ORDER BY event_id",
        [environments[0]],
      );
      assert.equal(stored.rows.length, 2);
      const evaluated = stored.rows.find(row => row.event_id === evaluationEventId);
      const exposed = stored.rows.find(row => row.event_id === exposureEventId);
      assert.ok(evaluated);
      assert.ok(exposed);
      assert.equal(evaluated.subject_id, digestFor(environments[0]));
      assert.equal(exposed.subject_id, digestFor(environments[0]));
      assert.equal(exposed.source_evaluation_event_id, evaluationEventId);
      assert.equal(Object.hasOwn(evaluated.payload, "subjectKey"), false);
      assert.equal(Object.hasOwn(evaluated.payload, "userId"), false);
      assert.equal(Object.hasOwn(evaluated.payload, "environmentId"), false);
      assert.equal(evaluated.payload.subjectId, digestFor(environments[0]));

      const repeated = await request("POST", "/analytics/events", developmentCredential.token, batch);
      assert.equal(repeated.status, 202);
      assert.deepEqual(await repeated.json(), { accepted: 0, duplicates: 2 });

      const conflict = await request("POST", "/analytics/events", developmentCredential.token, {
        events: [{ ...evaluationEvent, value: false }],
      });
      assert.equal(conflict.status, 409);

      const orphanExposure = await request("POST", "/analytics/events", developmentCredential.token, {
        events: [{
          ...exposureEvent,
          eventId: randomUUID(),
          evaluationEventId: randomUUID(),
        }],
      });
      assert.equal(orphanExposure.status, 400);

      const mismatchedExposure = await request("POST", "/analytics/events", developmentCredential.token, {
        events: [{
          ...exposureEvent,
          eventId: randomUUID(),
          subjectKey: "different-subject",
        }],
      });
      assert.equal(mismatchedExposure.status, 400);

      const aggregateOnlyEvent = {
        schemaVersion: 1,
        eventId: randomUUID(),
        occurredAt: "2026-11-23T12:00:02.123Z",
        flagKey: "checkout-v2",
        type: "feature_flag.evaluated",
        value: false,
        reason: "ROLLOUT",
      };
      const aggregateOnly = await request("POST", "/analytics/events", developmentCredential.token, {
        events: [aggregateOnlyEvent],
      });
      assert.equal(aggregateOnly.status, 202);
      const aggregateRow = await pool.query(
        "SELECT subject_id, payload FROM public.analytics_event WHERE environment_id = $1 AND event_id = $2",
        [environments[0], aggregateOnlyEvent.eventId],
      );
      assert.equal(aggregateRow.rows[0].subject_id, null);
      assert.equal(Object.hasOwn(aggregateRow.rows[0].payload, "subjectId"), false);

      const crossEnvironment = await request("POST", "/analytics/events", productionCredential.token, batch);
      assert.equal(crossEnvironment.status, 202);
      assert.deepEqual(await crossEnvironment.json(), { accepted: 2, duplicates: 0 });
      const productionSubject = await pool.query(
        "SELECT subject_id FROM public.analytics_event WHERE environment_id = $1 AND event_id = $2",
        [environments[1], evaluationEventId],
      );
      assert.equal(productionSubject.rows[0].subject_id, digestFor(environments[1]));
      assert.notEqual(productionSubject.rows[0].subject_id, evaluated.subject_id);

      const priorSecret = process.env.ANALYTICS_SUBJECT_HMAC_SECRET;
      delete process.env.ANALYTICS_SUBJECT_HMAC_SECRET;
      try {
        const secretUnavailable = await request("POST", "/analytics/events", developmentCredential.token, {
          events: [{ ...aggregateOnlyEvent, eventId: randomUUID(), subjectKey }],
        });
        assert.equal(secretUnavailable.status, 503);
      } finally {
        process.env.ANALYTICS_SUBJECT_HMAC_SECRET = priorSecret;
      }

      const oversized = await request("POST", "/analytics/events", developmentCredential.token, {
        events: Array.from({ length: 101 }, (_, index) => ({
          ...aggregateOnlyEvent,
          eventId: randomUUID(),
          occurredAt: new Date(Date.parse(aggregateOnlyEvent.occurredAt) + index).toISOString(),
        })),
      });
      assert.equal(oversized.status, 400);

      const assignment = assignExperimentVariant(experimentId, subjectKey, [
        { id: experimentVariantIds[0], key: "control", allocationWeight: 5_000, isControl: true },
        { id: experimentVariantIds[1], key: "treatment", allocationWeight: 5_000, isControl: false },
      ]);
      const experimentExposureEventId = randomUUID();
      const experimentExposureEvent = {
        schemaVersion: 1,
        eventId: experimentExposureEventId,
        occurredAt: "2026-11-23T12:00:03.123Z",
        flagKey: "checkout-v2",
        type: "experiment.exposed",
        experimentId,
        variantKey: assignment.variantKey,
        evaluationEventId,
        subjectKey,
      };
      const exposureResponse = await request("POST", "/analytics/events", developmentCredential.token, {
        events: [experimentExposureEvent],
      });
      assert.equal(exposureResponse.status, 202);
      assert.deepEqual(await exposureResponse.json(), { accepted: 1, duplicates: 0 });

      const storedExposure = await pool.query(
        "SELECT event_type, subject_id, source_evaluation_event_id, experiment_id, experiment_variant_id, source_exposure_event_id, conversion_key, payload FROM public.analytics_event WHERE environment_id = $1 AND event_id = $2",
        [environments[0], experimentExposureEventId],
      );
      assert.equal(storedExposure.rows.length, 1);
      assert.equal(storedExposure.rows[0].event_type, "experiment.exposed");
      assert.equal(storedExposure.rows[0].subject_id, digestFor(environments[0]));
      assert.equal(storedExposure.rows[0].source_evaluation_event_id, evaluationEventId);
      assert.equal(storedExposure.rows[0].experiment_id, experimentId);
      assert.equal(storedExposure.rows[0].experiment_variant_id, assignment.variantId);
      assert.equal(storedExposure.rows[0].source_exposure_event_id, null);
      assert.equal(storedExposure.rows[0].conversion_key, null);
      assert.equal(Object.hasOwn(storedExposure.rows[0].payload, "subjectKey"), false);

      const conversionEventId = randomUUID();
      const conversionEvent = {
        schemaVersion: 1,
        eventId: conversionEventId,
        occurredAt: "2026-11-23T12:05:00.123Z",
        flagKey: "checkout-v2",
        type: "experiment.converted",
        experimentId,
        variantKey: assignment.variantKey,
        conversionKey: "purchase-complete",
        exposureEventId: experimentExposureEventId,
        subjectKey,
      };
      const conversionResponse = await request("POST", "/analytics/events", developmentCredential.token, {
        events: [conversionEvent],
      });
      assert.equal(conversionResponse.status, 202);
      assert.deepEqual(await conversionResponse.json(), { accepted: 1, duplicates: 0 });

      const storedConversion = await pool.query(
        "SELECT event_type, subject_id, source_evaluation_event_id, experiment_id, experiment_variant_id, source_exposure_event_id, conversion_key, payload FROM public.analytics_event WHERE environment_id = $1 AND event_id = $2",
        [environments[0], conversionEventId],
      );
      assert.equal(storedConversion.rows.length, 1);
      assert.equal(storedConversion.rows[0].event_type, "experiment.converted");
      assert.equal(storedConversion.rows[0].subject_id, digestFor(environments[0]));
      assert.equal(storedConversion.rows[0].source_evaluation_event_id, null);
      assert.equal(storedConversion.rows[0].experiment_id, experimentId);
      assert.equal(storedConversion.rows[0].experiment_variant_id, assignment.variantId);
      assert.equal(storedConversion.rows[0].source_exposure_event_id, experimentExposureEventId);
      assert.equal(storedConversion.rows[0].conversion_key, "purchase-complete");
      assert.equal(Object.hasOwn(storedConversion.rows[0].payload, "subjectKey"), false);

      const duplicateConversion = await request("POST", "/analytics/events", developmentCredential.token, {
        events: [conversionEvent],
      });
      assert.equal(duplicateConversion.status, 202);
      assert.deepEqual(await duplicateConversion.json(), { accepted: 0, duplicates: 1 });

      const conflictConversion = await request("POST", "/analytics/events", developmentCredential.token, {
        events: [{ ...conversionEvent, conversionKey: "account-created" }],
      });
      assert.equal(conflictConversion.status, 409);

      for (const invalid of [
        { ...experimentExposureEvent, eventId: randomUUID(), subjectKey: undefined },
        { ...experimentExposureEvent, eventId: randomUUID(), experimentId: randomUUID() },
        { ...experimentExposureEvent, eventId: randomUUID(), variantKey: assignment.variantKey === "control" ? "treatment" : "control" },
        { ...experimentExposureEvent, eventId: randomUUID(), evaluationEventId: randomUUID() },
        { ...conversionEvent, eventId: randomUUID(), exposureEventId: randomUUID() },
        { ...conversionEvent, eventId: randomUUID(), subjectKey: "different-subject" },
        { ...conversionEvent, eventId: randomUUID(), variantKey: assignment.variantKey === "control" ? "treatment" : "control" },
        { ...conversionEvent, eventId: randomUUID(), conversionKey: "Purchase_Complete" },
      ]) {
        assert.equal(
          (await request("POST", "/analytics/events", developmentCredential.token, { events: [invalid] })).status,
          400,
        );
      }

      await pool.query("UPDATE public.experiment SET status = 'paused' WHERE id = $1", [experimentId]);
      const pausedExposure = await request("POST", "/analytics/events", developmentCredential.token, {
        events: [{ ...experimentExposureEvent, eventId: randomUUID(), occurredAt: "2026-11-23T12:00:04.123Z" }],
      });
      assert.equal(pausedExposure.status, 400);

      const lateConversion = { ...conversionEvent, eventId: randomUUID(), occurredAt: "2026-11-23T12:10:00.123Z" };
      const lateConversionResponse = await request("POST", "/analytics/events", developmentCredential.token, {
        events: [lateConversion],
      });
      assert.equal(lateConversionResponse.status, 202);
    });


    await t.test("analytics ingestion has an independent per-credential request budget", async () => {
      const repeatedBatch = {
        events: [{
          schemaVersion: 1,
          eventId: randomUUID(),
          occurredAt: "2026-11-24T12:00:00.123Z",
          flagKey: "checkout-v2",
          type: "feature_flag.evaluated",
          value: true,
          reason: "CONFIGURED",
        }],
      };
      // The preceding analytics test made one request with the production credential.
      for (let index = 1; index < ANALYTICS_INGESTION_RATE_LIMIT_MAX_REQUESTS; index += 1) {
        const accepted = await request("POST", "/analytics/events", productionCredential.token, repeatedBatch);
        assert.equal(accepted.status, 202);
      }
      const limited = await request("POST", "/analytics/events", productionCredential.token, repeatedBatch);
      assert.equal(limited.status, 429);
      const retryAfter = Number(limited.headers.get("retry-after"));
      assert.ok(Number.isInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 60);
    });

    await t.test("EXP-004 reports privacy-safe experiment conversion outcomes by variant", async () => {
      const reportPath = (selectedExperimentId = experimentId, query = "from=2026-11-23&to=2026-11-23&conversionKey=purchase-complete", selectedEnvironmentId = environments[0]) =>
        `/organizations/${organizationId}/projects/${projectId}/environments/${selectedEnvironmentId}/experiments/${selectedExperimentId}/report?${query}`;

      assert.equal((await request("GET", reportPath(), undefined)).status, 401);
      assert.equal((await request("GET", reportPath(), developmentCredential.token)).status, 401);

      const response = await request("GET", reportPath(), ownerToken);
      assert.equal(response.status, 200);
      const report = await response.json();
      assert.deepEqual(report.experiment, {
        id: experimentId,
        key: "checkout-ab",
        name: "Checkout experiment",
        status: "paused",
        flagKey: "checkout-v2",
      });
      assert.equal(report.environmentId, environments[0]);
      assert.equal(report.from, "2026-11-23");
      assert.equal(report.to, "2026-11-23");
      assert.equal(report.conversionKey, "purchase-complete");
      assert.equal(report.analysis.status, "descriptive_only");
      assert.equal(report.analysis.inferentialTest, null);
      assert.equal(report.analysis.checks.binarySubjectOutcome.status, "validated");
      assert.equal(report.analysis.checks.singleVariantPerSubject.status, "validated");
      assert.equal(report.analysis.checks.singleVariantPerSubject.crossVariantSubjectCount, "0");
      assert.equal(report.analysis.checks.stableAssignment.status, "unverifiable");
      assert.equal(report.analysis.checks.sampleRatioMismatch.status, "not_evaluated");
      assert.ok(report.analysis.blockingReasons.includes("HISTORICAL_ASSIGNMENT_AND_ALLOCATION_NOT_RETAINED"));
      assert.ok(report.analysis.limitations.some(item => item.includes("No p-values")));
      assert.equal(report.bayesianAnalysis.status, "exploratory_only");
      assert.equal(report.bayesianAnalysis.model, "beta_binomial");
      assert.equal(report.bayesianAnalysis.decisionEligible, false);
      assert.deepEqual(report.bayesianAnalysis.prior, {
        distribution: "beta",
        alpha: "1",
        beta: "1",
      });
      assert.equal(report.bayesianAnalysis.variants.length, report.variants.length);
      for (const variant of report.variants) {
        const posterior = report.bayesianAnalysis.variants.find(
          item => item.variantId === variant.variantId,
        );
        assert.ok(posterior, "each report variant has a Bayesian summary");
        assert.equal(posterior.exposedSubjectCount, variant.exposedSubjectCount);
        assert.equal(posterior.convertedSubjectCount, variant.convertedSubjectCount);
        assert.equal(
          posterior.posterior.alpha,
          (BigInt(variant.convertedSubjectCount) + 1n).toString(),
        );
        assert.equal(
          posterior.posterior.beta,
          (
            BigInt(variant.exposedSubjectCount) -
            BigInt(variant.convertedSubjectCount) +
            1n
          ).toString(),
        );
      }
      assert.ok(
        report.bayesianAnalysis.limitations.some(item =>
          item.includes("Historical assignment and allocation snapshots are not retained"),
        ),
      );

      const sourceExposure = await pool.query(
        "SELECT event_id::text AS event_id, experiment_variant_id::text AS variant_id, subject_id, source_evaluation_event_id::text AS source_evaluation_event_id FROM public.analytics_event WHERE environment_id = $1 AND experiment_id = $2 AND event_type = 'experiment.exposed' ORDER BY occurred_at ASC LIMIT 1",
        [environments[0], experimentId],
      );
      assert.equal(sourceExposure.rows.length, 1);
      const exposedVariant = report.variants.find(variant => variant.variantId === sourceExposure.rows[0].variant_id);
      const unexposedVariant = report.variants.find(variant => variant.variantId !== sourceExposure.rows[0].variant_id);
      assert.ok(exposedVariant);
      assert.ok(unexposedVariant);

      // A subject appearing in more than one arm is an observable cohort-integrity failure.
      const crossVariantExposureId = randomUUID();
      const alternateVariant = unexposedVariant;
      const crossVariantPayload = {
        schemaVersion: 1,
        eventId: crossVariantExposureId,
        occurredAt: "2026-11-23T12:00:04.500Z",
        flagKey: "checkout-v2",
        type: "experiment.exposed",
        experimentId,
        variantKey: alternateVariant.variantKey,
        evaluationEventId: sourceExposure.rows[0].source_evaluation_event_id,
      };
      await pool.query(
        "INSERT INTO public.analytics_event (id, environment_id, event_id, schema_version, event_type, flag_key, occurred_at, subject_id, source_evaluation_event_id, experiment_id, experiment_variant_id, payload) VALUES ($1, $2, $3, 1, 'experiment.exposed', 'checkout-v2', $4, $5, $6, $7, $8, $9::jsonb)",
        [
          randomUUID(),
          environments[0],
          crossVariantExposureId,
          crossVariantPayload.occurredAt,
          sourceExposure.rows[0].subject_id,
          sourceExposure.rows[0].source_evaluation_event_id,
          experimentId,
          alternateVariant.variantId,
          JSON.stringify(crossVariantPayload),
        ],
      );
      // This fixture writes directly to PostgreSQL, bypassing ingestion-service cache invalidation.
      invalidateExperimentReportCacheForEnvironment(environments[0]);
      try {
        const contaminatedResponse = await request("GET", reportPath(), ownerToken);
        assert.equal(contaminatedResponse.status, 200);
        const contaminated = await contaminatedResponse.json();
        assert.equal(contaminated.analysis.status, "descriptive_only");
        assert.equal(contaminated.analysis.checks.singleVariantPerSubject.status, "failed");
        assert.equal(contaminated.analysis.checks.singleVariantPerSubject.crossVariantSubjectCount, "1");
        assert.ok(contaminated.analysis.blockingReasons.includes("SUBJECT_APPEARS_IN_MULTIPLE_VARIANTS"));
      } finally {
        await pool.query(
          "DELETE FROM public.analytics_event WHERE environment_id = $1 AND event_id = $2",
          [environments[0], crossVariantExposureId],
        );
        invalidateExperimentReportCacheForEnvironment(environments[0]);
      }
      assert.deepEqual(report.totals, {
        exposureCount: "1",
        exposedSubjectCount: "1",
        conversionCount: "2",
        convertedSubjectCount: "1",
        conversionRatePercent: "100.00",
      });

      assert.deepEqual(report.variants.map(variant => variant.variantKey), ["control", "treatment"]);
      assert.deepEqual({
        exposureCount: exposedVariant.exposureCount,
        exposedSubjectCount: exposedVariant.exposedSubjectCount,
        conversionCount: exposedVariant.conversionCount,
        convertedSubjectCount: exposedVariant.convertedSubjectCount,
        conversionRatePercent: exposedVariant.conversionRatePercent,
        allocationWeightBasisPoints: exposedVariant.allocationWeightBasisPoints,
      }, {
        exposureCount: "1",
        exposedSubjectCount: "1",
        conversionCount: "2",
        convertedSubjectCount: "1",
        conversionRatePercent: "100.00",
        allocationWeightBasisPoints: 5_000,
      });
      assert.deepEqual({
        exposureCount: unexposedVariant.exposureCount,
        exposedSubjectCount: unexposedVariant.exposedSubjectCount,
        conversionCount: unexposedVariant.conversionCount,
        convertedSubjectCount: unexposedVariant.convertedSubjectCount,
        conversionRatePercent: unexposedVariant.conversionRatePercent,
        allocationWeightBasisPoints: unexposedVariant.allocationWeightBasisPoints,
      }, {
        exposureCount: "0",
        exposedSubjectCount: "0",
        conversionCount: "0",
        convertedSubjectCount: "0",
        conversionRatePercent: null,
        allocationWeightBasisPoints: 5_000,
      });
      assert.equal(JSON.stringify(report).includes("subjectId"), false);
      assert.equal(JSON.stringify(report).includes("subjectKey"), false);

      // The experiment belongs to the project, while event attribution is environment-scoped.
      const productionEnvironmentReport = await request(
        "GET",
        reportPath(experimentId, undefined, environments[1]),
        ownerToken,
      );
      assert.equal(productionEnvironmentReport.status, 200);
      const productionReport = await productionEnvironmentReport.json();
      assert.equal(productionReport.experiment.id, experimentId);
      assert.equal(productionReport.environmentId, environments[1]);
      assert.deepEqual(productionReport.totals, {
        exposureCount: "0",
        exposedSubjectCount: "0",
        conversionCount: "0",
        convertedSubjectCount: "0",
        conversionRatePercent: null,
      });
      assert.deepEqual(productionReport.variants.map(variant => ({
        variantKey: variant.variantKey,
        exposureCount: variant.exposureCount,
        exposedSubjectCount: variant.exposedSubjectCount,
        conversionCount: variant.conversionCount,
        convertedSubjectCount: variant.convertedSubjectCount,
        conversionRatePercent: variant.conversionRatePercent,
      })), [
        {
          variantKey: "control",
          exposureCount: "0",
          exposedSubjectCount: "0",
          conversionCount: "0",
          convertedSubjectCount: "0",
          conversionRatePercent: null,
        },
        {
          variantKey: "treatment",
          exposureCount: "0",
          exposedSubjectCount: "0",
          conversionCount: "0",
          convertedSubjectCount: "0",
          conversionRatePercent: null,
        },
      ]);

      // Environment has no separate status; soft-archived environments are not reportable.
      await pool.query("UPDATE public.environment SET archived_at = NOW() WHERE id = $1", [environments[0]]);
      try {
        assert.equal((await request("GET", reportPath(), ownerToken)).status, 404);
      } finally {
        await pool.query("UPDATE public.environment SET archived_at = NULL WHERE id = $1", [environments[0]]);
      }

      const member = await request("GET", reportPath(), memberToken);
      assert.equal(member.status, 200, "members with analytics:read may view experiment reports");
      assert.deepEqual(await member.json(), report);

      for (const invalidQuery of [
        "from=2026-02-30&to=2026-03-01&conversionKey=purchase-complete",
        "from=2026-11-23&to=2026-11-23",
        "from=2026-11-23&to=2026-11-23&conversionKey=Purchase_Complete",
        "from=2026-11-01&to=2026-12-02&conversionKey=purchase-complete",
        "from=2026-11-23&to=2026-11-23&conversionKey=purchase-complete&environmentId=" + environments[1],
      ]) {
        assert.equal((await request("GET", reportPath(experimentId, invalidQuery), ownerToken)).status, 400);
      }

      assert.equal(
        (await request("GET", reportPath(randomUUID()), ownerToken)).status,
        404,
        "an experiment outside the selected project must not be disclosed",
      );
      assert.equal(
        (await request(
          "GET",
          reportPath().replace("/organizations/" + organizationId, "/organizations/" + randomUUID()),
          ownerToken,
        )).status,
        403,
        "a non-member cannot read experiment reports through an arbitrary organization route",
      );
      assert.equal(
        (await request(
          "GET",
          reportPath().replace("/organizations/" + organizationId, "/organizations/" + foreignOrganizationId),
          foreignOwnerToken,
        )).status,
        404,
        "a valid foreign-tenant owner cannot substitute a project/environment/experiment from tenant A",
      );
      const reportingService = app.get(ExperimentReportingService);
      await assert.rejects(
        () => reportingService.getReport(
          { subject: ownerId },
          "x".repeat(256),
          projectId,
          environments[0],
          experimentId,
          {
            from: "2026-11-23",
            to: "2026-11-23",
            conversionKey: "purchase-complete",
          },
        ),
        error => error?.message === "Experiment report scope is invalid.",
        "the service rejects overlong opaque organization IDs before its membership query",
      );
    });


    await t.test("ANALYTICS-004 rebuilds bounded UTC daily rollups deterministically", async () => {
      const aggregation = app.get(AnalyticsAggregationService);
      const start = new Date("2026-11-23T00:00:00.000Z");
      const end = new Date("2026-11-24T00:00:00.000Z");

      const first = await aggregation.rebuildDailyRollups(start, end);
      assert.deepEqual(first, {
        startInclusive: "2026-11-23",
        endExclusive: "2026-11-24",
        days: 1,
        rowsRebuilt: 2,
      });

      const readRollups = () => prisma.analyticsDailyRollup.findMany({
        where: {
          environmentId: { in: environments },
          bucketDate: start,
        },
      });
      const findForEnvironment = (rows, environmentId) =>
        rows.find(row => row.environmentId === environmentId && row.flagKey === "checkout-v2");

      const initialRows = await readRollups();
      const initialDevelopment = findForEnvironment(initialRows, environments[0]);
      const initialProduction = findForEnvironment(initialRows, environments[1]);
      assert.ok(initialDevelopment);
      assert.ok(initialProduction);
      assert.equal(initialDevelopment.evaluationCount, 2n);
      assert.equal(initialDevelopment.enabledEvaluationCount, 1n);
      assert.equal(initialDevelopment.disabledEvaluationCount, 1n);
      assert.equal(initialDevelopment.exposureCount, 1n);
      assert.equal(initialProduction.evaluationCount, 1n);
      assert.equal(initialProduction.enabledEvaluationCount, 1n);
      assert.equal(initialProduction.disabledEvaluationCount, 0n);
      assert.equal(initialProduction.exposureCount, 1n);
      assert.equal(initialDevelopment.bucketDate.toISOString(), start.toISOString());

      const makeEvaluation = (occurredAt, value) => {
        const eventId = randomUUID();
        return {
          environmentId: environments[0],
          eventId,
          schemaVersion: 1,
          eventType: "feature_flag.evaluated",
          flagKey: "checkout-v2",
          occurredAt: new Date(occurredAt),
          subjectId: null,
          sourceEvaluationEventId: null,
          payload: {
            schemaVersion: 1,
            eventId,
            occurredAt,
            flagKey: "checkout-v2",
            type: "feature_flag.evaluated",
            value,
            reason: value ? "CONFIGURED" : "ROLLOUT",
          },
        };
      };

      // A late-arriving event belongs to the prior UTC day; the end boundary is exclusive.
      await prisma.analyticsEvent.createMany({
        data: [
          makeEvaluation("2026-11-23T23:59:59.999Z", false),
          makeEvaluation("2026-11-24T00:00:00.000Z", true),
        ],
      });

      const [second, concurrentRetry] = await Promise.all([
        aggregation.rebuildDailyRollups(start, end),
        aggregation.rebuildDailyRollups(start, end),
      ]);
      assert.equal(second.rowsRebuilt, 2);
      assert.equal(concurrentRetry.rowsRebuilt, 2);

      const rebuiltRows = await readRollups();
      assert.equal(rebuiltRows.length, 2);
      const development = findForEnvironment(rebuiltRows, environments[0]);
      const production = findForEnvironment(rebuiltRows, environments[1]);
      assert.ok(development);
      assert.ok(production);
      assert.equal(development.evaluationCount, 3n);
      assert.equal(development.enabledEvaluationCount, 1n);
      assert.equal(development.disabledEvaluationCount, 2n);
      assert.equal(development.exposureCount, 1n);
      assert.equal(production.evaluationCount, 1n);
      assert.equal(production.enabledEvaluationCount, 1n);
      assert.equal(production.exposureCount, 1n);

      const nextDayRows = await prisma.analyticsDailyRollup.findMany({
        where: {
          environmentId: { in: environments },
          bucketDate: new Date("2026-11-24T00:00:00.000Z"),
        },
      });
      assert.equal(nextDayRows.length, 0);

      await assert.rejects(
        () => aggregation.rebuildDailyRollups(
          new Date("2026-11-23T12:00:00.000Z"),
          end,
        ),
        /UTC midnight/,
      );
      await assert.rejects(
        () => aggregation.rebuildDailyRollups(
          start,
          new Date("2026-12-25T00:00:00.000Z"),
        ),
        /31 days/,
      );
    });


    await t.test("ANALYTICS-005 exposes read-only environment statistics to authorized organization members", async () => {
      const statsPath = (environmentId, query = "from=2026-11-23&to=2026-11-23") =>
        `/organizations/${organizationId}/projects/${projectId}/environments/${environmentId}/analytics/stats?${query}`;

      assert.equal((await request("GET", statsPath(environments[0]), undefined)).status, 401);
      assert.equal((await request("GET", statsPath(environments[0]), developmentCredential.token)).status, 401);

      const development = await request("GET", statsPath(environments[0]), ownerToken);
      assert.equal(development.status, 200);
      const developmentBody = await development.json();
      assert.deepEqual(developmentBody, {
        environmentId: environments[0],
        from: "2026-11-23",
        to: "2026-11-23",
        totals: {
          evaluationCount: "3",
          enabledEvaluationCount: "1",
          disabledEvaluationCount: "2",
          exposureCount: "1",
        },
        daily: [{
          date: "2026-11-23",
          flagKey: "checkout-v2",
          evaluationCount: "3",
          enabledEvaluationCount: "1",
          disabledEvaluationCount: "2",
          exposureCount: "1",
        }],
      });
      assert.equal(JSON.stringify(developmentBody).includes("subjectId"), false);
      assert.equal(JSON.stringify(developmentBody).includes("payload"), false);

      const member = await request("GET", statsPath(environments[0]), memberToken);
      assert.equal(member.status, 200, "read-only organization members may view aggregate analytics");
      assert.deepEqual(await member.json(), developmentBody);

      const production = await request("GET", statsPath(environments[1]), ownerToken);
      assert.equal(production.status, 200);
      assert.deepEqual((await production.json()).totals, {
        evaluationCount: "1",
        enabledEvaluationCount: "1",
        disabledEvaluationCount: "0",
        exposureCount: "1",
      });

      const filtered = await request(
        "GET",
        statsPath(environments[0], "from=2026-11-23&to=2026-11-23&flagKey=checkout-v2"),
        ownerToken,
      );
      assert.equal(filtered.status, 200);
      assert.deepEqual((await filtered.json()).daily, developmentBody.daily);

      const maximumRange = await request(
        "GET",
        statsPath(environments[0], "from=2026-11-01&to=2026-12-01"),
        ownerToken,
      );
      assert.equal(maximumRange.status, 200, "the inclusive 31-calendar-day maximum is accepted");
      assert.deepEqual((await maximumRange.json()).totals, developmentBody.totals);

      const empty = await request(
        "GET",
        statsPath(environments[0], "from=2026-11-23&to=2026-11-23&flagKey=not-yet-created"),
        ownerToken,
      );
      assert.equal(empty.status, 200);
      const emptyBody = await empty.json();
      assert.deepEqual(emptyBody.totals, {
        evaluationCount: "0",
        enabledEvaluationCount: "0",
        disabledEvaluationCount: "0",
        exposureCount: "0",
      });
      assert.deepEqual(emptyBody.daily, []);

      for (const invalidQuery of [
        "from=2026-02-30&to=2026-03-01",
        "from=2026-11-23",
        "from=2026-11-24&to=2026-11-23",
        "from=2026-11-01&to=2026-12-02",
        "from=2026-11-23&to=2026-11-23&flagKey=Checkout",
        "from=2026-11-23&to=2026-11-23&environmentId=" + environments[1],
      ]) {
        assert.equal((await request("GET", statsPath(environments[0], invalidQuery), ownerToken)).status, 400);
      }

      assert.equal(
        (await request(
          "GET",
          statsPath(environments[0]).replace("/organizations/" + organizationId, "/organizations/" + randomUUID()),
          ownerToken,
        )).status,
        403,
        "a non-member cannot read analytics through an arbitrary organization route",
      );
      assert.equal(
        (await request(
          "GET",
          statsPath(environments[0]).replace("/organizations/" + organizationId, "/organizations/" + foreignOrganizationId),
          foreignOwnerToken,
        )).status,
        404,
        "a valid foreign-tenant owner cannot substitute tenant A analytics project/environment IDs",
      );
      assert.equal(
        (await request("GET", statsPath(randomUUID()), ownerToken)).status,
        404,
        "an environment outside the selected project must not be disclosed",
      );
    });

    await t.test("rate limits each valid evaluation credential and returns Retry-After", async () => {
      const issued = await request("POST", credentialPath(environments[0]), ownerToken, {
        name: "Rate Limit Integration",
      });
      assert.equal(issued.status, 201);
      const rateLimitedCredential = await issued.json();
      const body = {
        flagKey: "checkout-v2",
        context: { userId: "rate-limit-user" },
      };

      for (let index = 0; index < EVALUATION_RATE_LIMIT_MAX_REQUESTS; index += 1) {
        const response = await request(
          "POST",
          "/evaluation",
          rateLimitedCredential.token,
          body,
        );
        assert.equal(response.status, 200, `request ${index + 1} should remain within the configured budget`);
      }

      const limited = await request(
        "POST",
        "/evaluation",
        rateLimitedCredential.token,
        body,
      );
      assert.equal(limited.status, 429);
      const retryAfter = Number(limited.headers.get("retry-after"));
      assert.ok(Number.isInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 60);
    });

    await t.test("invalid payloads return 400 and unknown flags share the safe default", async () => {
      for (const body of [
        { flagKey: "checkout-v2" },
        { flagKey: "checkout-v2", context: { userId: "user-1" }, environmentId: environments[1] },
      ]) {
        assert.equal((await request("POST", "/evaluation", developmentCredential.token, body)).status, 400);
      }
      const unknown = await request("POST", "/evaluation", developmentCredential.token, {
        flagKey: "unknown-flag",
        context: { userId: "evaluation-test-user" },
      });
      assert.equal(unknown.status, 200);
      assert.deepEqual(await unknown.json(), { flagKey: "unknown-flag", value: false, reason: "DEFAULT" });
    });

    await t.test("revocation is environment-scoped and immediately invalidates only that token", async () => {
      const wrongEnvironment = await request(
        "DELETE",
        credentialPath(environments[1]) + "/" + developmentCredential.id,
        ownerToken,
      );
      assert.equal(wrongEnvironment.status, 404);

      const revoke = await request(
        "DELETE",
        credentialPath(environments[0]) + "/" + developmentCredential.id,
        ownerToken,
      );
      assert.equal(revoke.status, 200);
      assert.deepEqual(await revoke.json(), { revoked: true });

      assert.equal(
        (await request("POST", "/evaluation", developmentCredential.token, {
          flagKey: "checkout-v2", context: { userId: "evaluation-test-user" },
        })).status,
        401,
      );
      assert.equal(
        (await request("POST", "/evaluation", productionCredential.token, {
          flagKey: "checkout-v2", context: { userId: "evaluation-test-user" },
        })).status,
        200,
      );
    });
  } finally {
    if (app && prisma) {
      await prisma.approvalRequest.deleteMany({ where: { organizationId: { in: [organizationId, foreignOrganizationId] } } });
      await prisma.auditEvent.deleteMany({ where: { organizationId: { in: [organizationId, foreignOrganizationId] } } });
      await prisma.analyticsDailyRollup.deleteMany({ where: { environmentId: { in: [...environments, foreignEnvironmentId] } } });
      await prisma.analyticsEvent.deleteMany({ where: { environmentId: { in: [...environments, foreignEnvironmentId] } } });
      await prisma.evaluationCredential.deleteMany({ where: { environmentId: { in: [...environments, foreignEnvironmentId] } } });
      await prisma.experimentVariant.deleteMany({ where: { experimentId } });
      await prisma.experiment.deleteMany({ where: { id: experimentId } });
      await prisma.flagEnvironmentConfig.deleteMany({ where: { projectId: { in: [projectId, foreignProjectId] } } });
      await prisma.featureFlag.deleteMany({ where: { projectId: { in: [projectId, foreignProjectId] } } });
      await prisma.environment.deleteMany({ where: { projectId: { in: [projectId, foreignProjectId] } } });
      await prisma.project.deleteMany({ where: { id: { in: [projectId, foreignProjectId] } } });
      await app.close();
    } else if (app) {
      await app.close();
    }
    await pool.query('DELETE FROM auth.member WHERE "userId" = ANY($1::text[])', [[ownerId, adminId, memberId, foreignOwnerId]]);
    await pool.query('DELETE FROM auth.organization WHERE "id" = ANY($1::text[])', [[organizationId, foreignOrganizationId]]);
    await pool.query('DELETE FROM auth."user" WHERE "id" = ANY($1::text[])', [[ownerId, adminId, memberId, foreignOwnerId]]);
    await pool.end();
    if (previousAnalyticsSecret === undefined) {
      delete process.env.ANALYTICS_SUBJECT_HMAC_SECRET;
    } else {
      process.env.ANALYTICS_SUBJECT_HMAC_SECRET = previousAnalyticsSecret;
    }
    await new Promise(resolve => jwksServer.close(resolve));
  }
});
