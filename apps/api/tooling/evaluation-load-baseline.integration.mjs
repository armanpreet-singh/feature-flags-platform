import assert from "node:assert/strict";
import { appendFile } from "node:fs/promises";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import "reflect-metadata";
import { Pool } from "pg";
import test from "node:test";
import { NestFactory } from "@nestjs/core";

import { AppModule } from "../dist/app.module.js";
import { createApiFastifyAdapter } from "../dist/http/api-fastify-adapter.js";
import { EVALUATION_RATE_LIMIT_MAX_REQUESTS } from "../dist/evaluation/evaluation-rate-limiter.js";

const FLAG_KEY = "obs-005-load-test";
const CONCURRENCY_PROFILES = [1, 4, 8];
const REQUESTS_PER_PROFILE = 120;
const WARMUP_REQUESTS_PER_PROFILE = 8;
const CREDENTIALS_PER_PROFILE = 4;
const API_LOG_LEVEL = "silent";
const REQUEST_TIMEOUT_MS = Number(process.env.OBS005_REQUEST_TIMEOUT_MS ?? 30_000);

function percentile(values, fraction) {
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.max(0, Math.ceil(fraction * sorted.length) - 1);
  return sorted[index] ?? 0;
}

function roundMilliseconds(value) {
  return Number(value.toFixed(3));
}

function summarizeLatency(latencies) {
  const sorted = [...latencies].sort((left, right) => left - right);
  const total = sorted.reduce((sum, value) => sum + value, 0);
  return {
    min: roundMilliseconds(sorted[0] ?? 0),
    mean: roundMilliseconds(total / Math.max(1, sorted.length)),
    p50: roundMilliseconds(percentile(sorted, 0.50)),
    p95: roundMilliseconds(percentile(sorted, 0.95)),
    p99: roundMilliseconds(percentile(sorted, 0.99)),
    max: roundMilliseconds(sorted[sorted.length - 1] ?? 0),
  };
}

async function runRequests({ apiOrigin, credentials, requestCount, concurrency, profileIndex, label }) {
  const latencies = new Array(requestCount);
  const failures = [];
  const statusCounts = {};
  let nextIndex = 0;

  const startedAt = performance.now();
  await Promise.all(
    Array.from({ length: Math.min(concurrency, requestCount) }, async () => {
      while (true) {
        const requestIndex = nextIndex;
        nextIndex += 1;
        if (requestIndex >= requestCount) return;

        const credential = credentials[requestIndex % credentials.length];
        if (!credential) {
          failures.push("missing fixture credential");
          continue;
        }

        const requestStartedAt = performance.now();
        try {
          const response = await fetch(apiOrigin + "/evaluation", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: "Bearer " + credential.token,
            },
            body: JSON.stringify({
              flagKey: FLAG_KEY,
              context: {
                userId: "obs-005-" + label + "-" + profileIndex + "-" + requestIndex,
                attributes: { plan: "standard" },
              },
            }),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          });

          const responseText = await response.text();
          const elapsedMs = performance.now() - requestStartedAt;
          statusCounts[String(response.status)] = (statusCounts[String(response.status)] ?? 0) + 1;

          if (response.status !== 200) {
            failures.push("HTTP " + response.status);
            continue;
          }

          let payload;
          try {
            payload = JSON.parse(responseText);
          } catch {
            failures.push("invalid JSON response");
            continue;
          }

          if (
            payload?.flagKey !== FLAG_KEY ||
            payload?.value !== true ||
            payload?.reason !== "CONFIGURED"
          ) {
            failures.push("unexpected evaluation response");
            continue;
          }

          // Only successful, semantically valid responses contribute to latency percentiles.
          latencies[requestIndex] = elapsedMs;
        } catch (error) {
          failures.push(error instanceof Error ? error.name : "unknown request failure");
        }
      }
    }),
  );

  const durationMs = performance.now() - startedAt;
  const latencySamples = latencies.filter(Number.isFinite);
  const successfulRequestCount = latencySamples.length;
  return {
    requestCount,
    successfulRequestCount,
    concurrency,
    durationMs: roundMilliseconds(durationMs),
    requestsPerSecond: Number((successfulRequestCount / Math.max(durationMs, 0.001) * 1_000).toFixed(2)),
    latencySampleCount: successfulRequestCount,
    latencyMs: summarizeLatency(latencySamples),
    statusCounts,
    failureCount: failures.length,
    failureKinds: [...new Set(failures)].slice(0, 5),
  };
}

test("OBS-005 records bounded evaluation HTTP latency and throughput baselines", async () => {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(
    connectionString,
    "DATABASE_URL must target disposable PostgreSQL for the OBS-005 load baseline",
  );

  process.env.NODE_ENV = "test";
  // This harness authenticates the evaluation route with evaluation credentials, not management JWTs.
  // Use the same non-resolving test identity origin as the other API integration suites.
  process.env.AUTH_JWT_ISSUER = "https://auth.example.test";
  process.env.AUTH_JWT_AUDIENCE = "feature-flags-api";
  process.env.AUTH_JWKS_URL = "https://auth.example.test/api/auth/jwks";
  process.env.API_LOG_LEVEL = API_LOG_LEVEL;
  process.env.API_METRICS_ENABLED = "false";

  assert.ok(
    Number.isSafeInteger(REQUEST_TIMEOUT_MS) && REQUEST_TIMEOUT_MS >= 1_000 && REQUEST_TIMEOUT_MS <= 120_000,
    "OBS005_REQUEST_TIMEOUT_MS must be an integer between 1000 and 120000 milliseconds",
  );

  const requestsPerCredential = Math.ceil(
    (REQUESTS_PER_PROFILE + WARMUP_REQUESTS_PER_PROFILE) / CREDENTIALS_PER_PROFILE,
  );
  assert.ok(
    requestsPerCredential <= EVALUATION_RATE_LIMIT_MAX_REQUESTS,
    "the OBS-005 workload must remain below the per-credential request budget",
  );

  const pool = new Pool({
    connectionString,
    max: 2,
    connectionTimeoutMillis: 5_000,
    application_name: "feature-flags-obs-005-load-fixture",
  });

  const organizationId = randomUUID();
  const projectId = randomUUID();
  const environmentId = randomUUID();
  const flagId = randomUUID();
  const configId = randomUUID();
  const fixtureSlug = "obs-005-" + organizationId.slice(0, 8);
  const credentialGroups = CONCURRENCY_PROFILES.map(() =>
    Array.from({ length: CREDENTIALS_PER_PROFILE }, () => {
      const token = "ff_eval_" + randomBytes(32).toString("base64url");
      return {
        id: randomUUID(),
        token,
        tokenHash: createHash("sha256").update(token, "utf8").digest("hex"),
      };
    }),
  );

  let fixtureSeeded = false;
  let application;

  let operationFailed = false;
  let operationFailure;

  try {
    const versionResult = await pool.query("SHOW server_version");
    const postgresVersion = String(versionResult.rows[0]?.server_version ?? "");
    assert.equal(
      Number(postgresVersion.split(".")[0]),
      18,
      "review the baseline when changing the CI-pinned PostgreSQL major version",
    );

    const seed = await pool.connect();
    try {
      await seed.query("BEGIN");
      await seed.query(
        'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW())',
        [organizationId, "OBS-005 Load Fixture", fixtureSlug],
      );
      await seed.query(
        "INSERT INTO public.project (id, organization_id, name, slug, created_at, updated_at) VALUES ($1, $2, $3, $4, NOW(), NOW())",
        [projectId, organizationId, "OBS-005 Load Fixture", fixtureSlug],
      );
      await seed.query(
        "INSERT INTO public.environment (id, project_id, name, key, created_at, updated_at) VALUES ($1, $2, $3, $4, NOW(), NOW())",
        [environmentId, projectId, "Load Test", "load-test"],
      );
      await seed.query(
        "INSERT INTO public.feature_flag (id, project_id, key, name, created_at, updated_at) VALUES ($1, $2, $3, $4, NOW(), NOW())",
        [flagId, projectId, FLAG_KEY, "OBS-005 Load Test"],
      );
      await seed.query(
        "INSERT INTO public.flag_environment_config (id, project_id, flag_id, environment_id, enabled, rollout_percentage, targeting, created_at, updated_at) VALUES ($1, $2, $3, $4, TRUE, 100, $5::jsonb, NOW(), NOW())",
        [configId, projectId, flagId, environmentId, JSON.stringify({ rules: [], segments: [] })],
      );

      for (let profileIndex = 0; profileIndex < credentialGroups.length; profileIndex += 1) {
        const credentials = credentialGroups[profileIndex] ?? [];
        for (let credentialIndex = 0; credentialIndex < credentials.length; credentialIndex += 1) {
          const credential = credentials[credentialIndex];
          if (!credential) continue;
          await seed.query(
            "INSERT INTO public.evaluation_credential (id, environment_id, name, token_hash, created_at) VALUES ($1, $2, $3, $4, NOW())",
            [
              credential.id,
              environmentId,
              "obs-005-" + profileIndex + "-" + credentialIndex,
              credential.tokenHash,
            ],
          );
        }
      }
      await seed.query("COMMIT");
      fixtureSeeded = true;
    } catch (error) {
      await seed.query("ROLLBACK");
      throw error;
    } finally {
      seed.release();
    }

    application = await NestFactory.create(
      AppModule,
      createApiFastifyAdapter(API_LOG_LEVEL),
      { logger: false },
    );
    await application.listen(0, "127.0.0.1");
    const apiOrigin = await application.getUrl();

    const profiles = [];
    for (let profileIndex = 0; profileIndex < CONCURRENCY_PROFILES.length; profileIndex += 1) {
      const concurrency = CONCURRENCY_PROFILES[profileIndex];
      const credentials = credentialGroups[profileIndex];
      assert.ok(concurrency);
      assert.ok(credentials);

      const warmup = await runRequests({
        apiOrigin,
        credentials,
        requestCount: WARMUP_REQUESTS_PER_PROFILE,
        concurrency,
        profileIndex,
        label: "warmup",
      });
      assert.equal(
        warmup.failureCount,
        0,
        "OBS-005 warm-up requests must all succeed at concurrency " + concurrency,
      );

      const measured = await runRequests({
        apiOrigin,
        credentials,
        requestCount: REQUESTS_PER_PROFILE,
        concurrency,
        profileIndex,
        label: "measured",
      });
      profiles.push({
        concurrency,
        warmupRequests: WARMUP_REQUESTS_PER_PROFILE,
        measuredRequests: REQUESTS_PER_PROFILE,
        credentialCount: credentials.length,
        requestsPerCredentialWithinRateLimitWindow: requestsPerCredential,
        ...measured,
      });
    }

    const totalFailures = profiles.reduce((sum, profile) => sum + profile.failureCount, 0);
    const baseline = {
      schema: "obs-005-evaluation-http-baseline-v1",
      capturedAtUtc: new Date().toISOString(),
      ci: {
        runId: process.env.GITHUB_RUN_ID ?? null,
        runNumber: process.env.GITHUB_RUN_NUMBER ?? null,
        commitSha: process.env.GITHUB_SHA ?? null,
      },
      environment: {
        node: process.version,
        postgres: postgresVersion,
        api: "NestJS/Fastify AppModule on one loopback HTTP listener",
        apiLogLevel: API_LOG_LEVEL,
        requestTimeoutMs: REQUEST_TIMEOUT_MS,
        metricsEnabled: false,
        database: "disposable CI PostgreSQL",
      },
      workload: {
        route: "POST /evaluation",
        flagState: "enabled, 100% rollout, no targeting rules",
        requestContext: "one stable-shape user context with one scalar attribute",
        concurrencyProfiles: CONCURRENCY_PROFILES,
        warmupRequestsPerProfile: WARMUP_REQUESTS_PER_PROFILE,
        measuredRequestsPerProfile: REQUESTS_PER_PROFILE,
        totalWarmupRequests: WARMUP_REQUESTS_PER_PROFILE * CONCURRENCY_PROFILES.length,
        totalMeasuredRequests: REQUESTS_PER_PROFILE * CONCURRENCY_PROFILES.length,
        credentialsPerProfile: CREDENTIALS_PER_PROFILE,
        rateLimitPerCredentialPerMinute: EVALUATION_RATE_LIMIT_MAX_REQUESTS,
        requestsPerCredentialPerProfile: requestsPerCredential,
      },
      profiles,
      totalFailures,
      interpretation: "A repeatable CI fixture baseline, not an SLO, production capacity estimate, or Neon performance claim.",
    };

    console.log("OBS005_BASELINE_JSON=" + JSON.stringify(baseline));
    assert.equal(totalFailures, 0, "all measured evaluation requests must return the expected HTTP 200 response");
    for (const profile of profiles) {
      assert.equal(profile.requestCount, REQUESTS_PER_PROFILE);
      assert.equal(profile.successfulRequestCount, REQUESTS_PER_PROFILE);
      assert.equal(profile.latencySampleCount, REQUESTS_PER_PROFILE);
      assert.equal(profile.statusCounts["200"], REQUESTS_PER_PROFILE);
      assert.equal(profile.failureCount, 0);
    }

    const summaryPath = process.env.GITHUB_STEP_SUMMARY;
    if (summaryPath) {
      const rows = profiles.map((profile) =>
        "| " + profile.concurrency +
        " | " + profile.measuredRequests +
        " | " + profile.latencyMs.p50 +
        " | " + profile.latencyMs.p95 +
        " | " + profile.latencyMs.p99 +
        " | " + profile.requestsPerSecond + " |",
      ).join("\n");
      await appendFile(
        summaryPath,
        "\n## OBS-005 evaluation HTTP baseline\n\n" +
          "Disposable PostgreSQL " + postgresVersion +
          "; Node " + process.version +
          "; one API process; loopback HTTP; metrics disabled; request logging silent; per-request timeout " + REQUEST_TIMEOUT_MS + " ms.\n\n" +
          "| Concurrency | Measured requests | p50 ms | p95 ms | p99 ms | Requests/sec |\n" +
          "|---:|---:|---:|---:|---:|---:|\n" +
          rows +
          "\n\nNo latency threshold is enforced. These measurements describe this CI runner and fixture only.\n",
        "utf8",
      );
    }
  } finally {
    try {
      if (application) await application.close();
    } finally {
      try {
        if (fixtureSeeded) {
          const cleanup = await pool.connect();
          let cleanupFailure: unknown;
          let cleanupFailed = false;
          try {
            await cleanup.query("BEGIN");
            await cleanup.query("DELETE FROM public.evaluation_credential WHERE environment_id = $1", [environmentId]);
            await cleanup.query("DELETE FROM public.flag_environment_config WHERE id = $1", [configId]);
            await cleanup.query("DELETE FROM public.feature_flag WHERE id = $1", [flagId]);
            await cleanup.query("DELETE FROM public.environment WHERE id = $1", [environmentId]);
            await cleanup.query("DELETE FROM public.project WHERE id = $1", [projectId]);
            await cleanup.query('DELETE FROM auth.organization WHERE "id" = $1', [organizationId]);
            await cleanup.query("COMMIT");
          } catch (error) {
            await cleanup.query("ROLLBACK").catch(() => {});
            cleanupFailure = error;
            cleanupFailed = true;
          } finally {
            cleanup.release();
          }
          if (cleanupFailed) throw cleanupFailure;
        }
      } catch (error) {
    operationFailed = true;
    operationFailure = error;
  }

  try {
    if (application) await application.close();
  } catch (error) {
    if (!operationFailed) {
      operationFailed = true;
      operationFailure = error;
    }
  }

  if (fixtureSeeded) {
    let cleanup;
    try {
      cleanup = await pool.connect();
    } catch (error) {
      if (!operationFailed) {
        operationFailed = true;
        operationFailure = error;
      }
    }

    if (cleanup) {
      let transactionFailed = false;
      let transactionFailure;
      try {
        await cleanup.query("BEGIN");
        await cleanup.query("DELETE FROM public.evaluation_credential WHERE environment_id = $1", [environmentId]);
        await cleanup.query("DELETE FROM public.flag_environment_config WHERE id = $1", [configId]);
        await cleanup.query("DELETE FROM public.feature_flag WHERE id = $1", [flagId]);
        await cleanup.query("DELETE FROM public.environment WHERE id = $1", [environmentId]);
        await cleanup.query("DELETE FROM public.project WHERE id = $1", [projectId]);
        await cleanup.query('DELETE FROM auth.organization WHERE "id" = $1', [organizationId]);
        await cleanup.query("COMMIT");
      } catch (error) {
        await cleanup.query("ROLLBACK").catch(() => {});
        transactionFailed = true;
        transactionFailure = error;
      }

      try {
        cleanup.release();
      } catch (error) {
        if (!transactionFailed) {
          transactionFailed = true;
          transactionFailure = error;
        }
      }

      if (transactionFailed && !operationFailed) {
        operationFailed = true;
        operationFailure = transactionFailure;
      }
    }
  }

  try {
    await pool.end();
  } catch (error) {
    if (!operationFailed) {
      operationFailed = true;
      operationFailure = error;
    }
  }

  if (operationFailed) throw operationFailure;
});
