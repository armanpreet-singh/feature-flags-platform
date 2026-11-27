import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import test from "node:test";
import { NestFactory } from "@nestjs/core";

import { AppModule } from "../dist/app.module.js";
import { AnalyticsAggregationService } from "../dist/analytics/analytics-aggregation.service.js";
import { PrismaService } from "../dist/prisma/prisma.service.js";

const ROLLUP_INDEX_NAME = "analytics_event_rollup_occurred_idx";
const FIXTURE_EVENT_COUNT = 120_000;

function collectIndexNames(node, names = []) {
  if (typeof node["Index Name"] === "string") names.push(node["Index Name"]);
  for (const child of node.Plans ?? []) collectIndexNames(child, names);
  return names;
}

test("daily analytics rollups use the selective time-window index and preserve counts", async () => {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(
    connectionString,
    "DATABASE_URL must target disposable CI PostgreSQL for this plan test",
  );

  process.env.NODE_ENV = "test";
  process.env.AUTH_JWT_ISSUER ??= "https://auth.example.test";
  process.env.AUTH_JWT_AUDIENCE ??= "feature-flags-api";
  process.env.AUTH_JWKS_URL ??= "https://auth.example.test/api/auth/jwks";

  const pool = new Pool({
    connectionString,
    max: 2,
    connectionTimeoutMillis: 5_000,
  });

  const organizationId = randomUUID();
  const fixtureName = "obs-004-rollup-" + organizationId.slice(0, 8);
  let application;
  let prisma;
  let projectId;
  let environmentId;

  const startInclusive = new Date("2098-03-10T00:00:00.000Z");
  const endExclusive = new Date("2098-03-12T00:00:00.000Z");

  try {
    await pool.query(
      'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW())',
      [organizationId, fixtureName, fixtureName],
    );

    application = await NestFactory.createApplicationContext(AppModule, {
      logger: false,
    });
    prisma = application.get(PrismaService);
    const aggregation = application.get(AnalyticsAggregationService);

    const project = await prisma.project.create({
      data: {
        organizationId,
        name: "OBS-004 Rollup Plan",
        slug: "obs-004-rollup-" + organizationId.slice(0, 8),
      },
    });
    projectId = project.id;

    const environment = await prisma.environment.create({
      data: {
        projectId,
        name: "Rollup Plan Fixture",
        key: "rollup-plan",
      },
    });
    environmentId = environment.id;

    // Store a representative year of mixed event traffic in timestamp order.
    // Only two event types contribute to daily rollup counters.
    const inserted = await pool.query(
      "WITH generated AS (" +
        " SELECT series.seq," +
        " CASE WHEN series.seq % 10 < 7 THEN 'feature_flag.evaluated'" +
        " WHEN series.seq % 10 < 9 THEN 'feature_flag.exposed'" +
        " ELSE 'experiment.converted' END AS event_type," +
        " CASE WHEN series.seq % 2 = 0 THEN 'rollup-even' ELSE 'rollup-odd' END AS flag_key," +
        " $2::timestamptz - INTERVAL '180 days'" +
        " + (series.seq % 365) * INTERVAL '1 day'" +
        " + (series.seq % 86400) * INTERVAL '1 second' AS occurred_at," +
        " lpad(to_hex(series.seq), 64, '0') AS subject_id," +
        " jsonb_build_object('value', CASE WHEN series.seq % 2 = 0 THEN 'true' ELSE 'false' END) AS payload" +
        " FROM generate_series(1, $3::integer) AS series(seq)" +
        ")" +
        " INSERT INTO public.analytics_event (" +
        " id, environment_id, event_id, schema_version, event_type, flag_key, occurred_at, subject_id, payload" +
        ")" +
        " SELECT gen_random_uuid(), $1::uuid, gen_random_uuid(), 1, event_type, flag_key," +
        " occurred_at, subject_id, payload FROM generated ORDER BY occurred_at",
      [environmentId, startInclusive, FIXTURE_EVENT_COUNT],
    );
    assert.equal(inserted.rowCount, FIXTURE_EVENT_COUNT);

    await pool.query("ANALYZE public.analytics_event");

    const explained = await pool.query(
      "EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)" +
        " SELECT event.environment_id, event.flag_key," +
        " (event.occurred_at AT TIME ZONE 'UTC')::date AS bucket_date," +
        " COUNT(*) FILTER (WHERE event.event_type = 'feature_flag.evaluated') AS evaluation_count," +
        " COUNT(*) FILTER (WHERE event.event_type = 'feature_flag.evaluated'" +
        " AND event.payload ->> 'value' = 'true') AS enabled_evaluation_count," +
        " COUNT(*) FILTER (WHERE event.event_type = 'feature_flag.evaluated'" +
        " AND event.payload ->> 'value' = 'false') AS disabled_evaluation_count," +
        " COUNT(*) FILTER (WHERE event.event_type = 'feature_flag.exposed') AS exposure_count" +
        " FROM public.analytics_event AS event" +
        " WHERE event.event_type IN ('feature_flag.evaluated', 'feature_flag.exposed')" +
        " AND event.occurred_at >= $1::timestamptz" +
        " AND event.occurred_at < $2::timestamptz" +
        " GROUP BY event.environment_id, event.flag_key," +
        " (event.occurred_at AT TIME ZONE 'UTC')::date",
      [startInclusive, endExclusive],
    );

    const plan = explained.rows[0]?.["QUERY PLAN"]?.[0]?.Plan;
    assert.ok(plan, "PostgreSQL must return an analyzed query plan");
    const indexNames = collectIndexNames(plan);
    assert.ok(
      indexNames.includes(ROLLUP_INDEX_NAME),
      "the rollup date-window query must use " +
        ROLLUP_INDEX_NAME +
        "; actual plan: " +
        JSON.stringify(plan),
    );

    const rebuilt = await aggregation.rebuildDailyRollups(
      startInclusive,
      endExclusive,
    );
    const actualRows = await prisma.analyticsDailyRollup.findMany({
      where: {
        environmentId,
        bucketDate: {
          gte: startInclusive,
          lt: endExclusive,
        },
      },
      orderBy: [{ bucketDate: "asc" }, { flagKey: "asc" }],
    });
    const expectedResult = await pool.query(
      "SELECT flag_key," +
        " (occurred_at AT TIME ZONE 'UTC')::date::text AS bucket_date," +
        " COUNT(*) FILTER (WHERE event_type = 'feature_flag.evaluated')::text AS evaluation_count," +
        " COUNT(*) FILTER (WHERE event_type = 'feature_flag.evaluated'" +
        " AND payload ->> 'value' = 'true')::text AS enabled_evaluation_count," +
        " COUNT(*) FILTER (WHERE event_type = 'feature_flag.evaluated'" +
        " AND payload ->> 'value' = 'false')::text AS disabled_evaluation_count," +
        " COUNT(*) FILTER (WHERE event_type = 'feature_flag.exposed')::text AS exposure_count" +
        " FROM public.analytics_event" +
        " WHERE environment_id = $1::uuid" +
        " AND event_type IN ('feature_flag.evaluated', 'feature_flag.exposed')" +
        " AND occurred_at >= $2::timestamptz AND occurred_at < $3::timestamptz" +
        " GROUP BY flag_key, (occurred_at AT TIME ZONE 'UTC')::date" +
        " ORDER BY bucket_date ASC, flag_key ASC",
      [environmentId, startInclusive, endExclusive],
    );

    const actual = actualRows.map((row) => ({
      bucket_date: row.bucketDate.toISOString().slice(0, 10),
      flag_key: row.flagKey,
      evaluation_count: row.evaluationCount.toString(),
      enabled_evaluation_count: row.enabledEvaluationCount.toString(),
      disabled_evaluation_count: row.disabledEvaluationCount.toString(),
      exposure_count: row.exposureCount.toString(),
    }));
    assert.deepEqual(actual, expectedResult.rows);
    assert.equal(rebuilt.rowsRebuilt, actualRows.length);
    assert.ok(actualRows.length > 0);
    assert.ok(
      actualRows.every(
        (row) => row.evaluationCount > 0n || row.exposureCount > 0n,
      ),
      "irrelevant event types must not create zero-only rollup buckets",
    );
  } finally {
    if (environmentId) {
      await pool.query(
        "DELETE FROM public.analytics_daily_rollup WHERE environment_id = $1::uuid",
        [environmentId],
      );
      await pool.query(
        "DELETE FROM public.analytics_event WHERE environment_id = $1::uuid",
        [environmentId],
      );
      await pool.query(
        "DELETE FROM public.environment WHERE id = $1::uuid",
        [environmentId],
      );
    }
    if (projectId) {
      await pool.query(
        "DELETE FROM public.project WHERE id = $1::uuid",
        [projectId],
      );
    }
    await pool.query(
      'DELETE FROM auth.organization WHERE "id" = $1',
      [organizationId],
    );
    if (application) await application.close();
    await pool.end();
  }
});
