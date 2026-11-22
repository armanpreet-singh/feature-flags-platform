import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import test from "node:test";
import "dotenv/config";

test("feature flag schema enforces project ownership, per-environment uniqueness and safe defaults", async () => {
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
  const organizationIds = [randomUUID(), randomUUID()];
  const projectIds = [randomUUID(), randomUUID()];
  const environmentIds = [randomUUID(), randomUUID(), randomUUID()];
  const flagIds = [randomUUID(), randomUUID(), randomUUID()];
  const configIds = [randomUUID(), randomUUID()];

  try {
    const tables = await pool.query(
      "SELECT to_regclass('public.feature_flag') AS feature_flag, to_regclass('public.flag_environment_config') AS flag_environment_config",
    );
    assert.ok(tables.rows[0].feature_flag, "feature_flag table must exist");
    assert.ok(
      tables.rows[0].flag_environment_config,
      "flag_environment_config table must exist",
    );

    const constraints = await pool.query(
      `SELECT conname, contype, array_length(conkey, 1) AS column_count
       FROM pg_constraint
       WHERE conrelid IN (
         'public.environment'::regclass,
         'public.feature_flag'::regclass,
         'public.flag_environment_config'::regclass
       )`,
    );
    const byName = new Map(constraints.rows.map((row) => [row.conname, row]));
    for (const name of [
      "environment_id_project_id_key",
      "feature_flag_project_key_key",
      "feature_flag_id_project_id_key",
      "feature_flag_name_non_empty_check",
      "feature_flag_key_format_check",
      "flag_environment_config_flag_environment_key",
      "flag_environment_config_rollout_percentage_check",
      "flag_environment_config_targeting_shape_check",
      "flag_environment_config_flag_project_fkey",
      "flag_environment_config_environment_project_fkey",
    ]) {
      assert.ok(byName.has(name), `Expected database constraint ${name}`);
    }
    assert.equal(byName.get("flag_environment_config_flag_project_fkey").column_count, 2);
    assert.equal(byName.get("flag_environment_config_environment_project_fkey").column_count, 2);

    await pool.query(
      'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW()), ($4, $5, $6, NOW())',
      [
        organizationIds[0],
        "Flag Schema Organization One",
        `flag-schema-org-one-${organizationIds[0]}`,
        organizationIds[1],
        "Flag Schema Organization Two",
        `flag-schema-org-two-${organizationIds[1]}`,
      ],
    );

    await pool.query(
      `INSERT INTO public.project
       (id, organization_id, name, slug, created_at, updated_at)
       VALUES ($1, $2, $3, $4, NOW(), NOW()), ($5, $6, $7, $8, NOW(), NOW())`,
      [
        projectIds[0], organizationIds[0], "Flag Schema Project One", `flag-schema-one-${projectIds[0]}`,
        projectIds[1], organizationIds[1], "Flag Schema Project Two", `flag-schema-two-${projectIds[1]}`,
      ],
    );

    await pool.query(
      `INSERT INTO public.environment
       (id, project_id, name, key, created_at, updated_at)
       VALUES ($1, $2, 'Development', 'development', NOW(), NOW()),
              ($3, $2, 'Staging', 'staging', NOW(), NOW()),
              ($4, $5, 'Production', 'production', NOW(), NOW())`,
      [environmentIds[0], projectIds[0], environmentIds[1], environmentIds[2], projectIds[1]],
    );

    await pool.query(
      `INSERT INTO public.feature_flag
       (id, project_id, key, name, created_at, updated_at)
       VALUES ($1, $2, 'checkout-v2', 'Checkout v2', NOW(), NOW()),
              ($3, $4, 'checkout-v2', 'Checkout v2', NOW(), NOW())`,
      [flagIds[0], projectIds[0], flagIds[1], projectIds[1]],
    );

    await assert.rejects(
      () => pool.query(
        `INSERT INTO public.feature_flag
         (id, project_id, key, name, created_at, updated_at)
         VALUES ($1, $2, 'checkout-v2', 'Duplicate checkout', NOW(), NOW())`,
        [flagIds[2], projectIds[0]],
      ),
      { code: "23505" },
      "flag keys are unique within a project",
    );

    await assert.rejects(
      () => pool.query(
        `INSERT INTO public.feature_flag
         (id, project_id, key, name, created_at, updated_at)
         VALUES ($1, $2, 'Checkout_V2', 'Invalid key', NOW(), NOW())`,
        [flagIds[2], projectIds[0]],
      ),
      { code: "23514" },
      "flag keys must be lowercase kebab-case",
    );

    await assert.rejects(
      () => pool.query(
        `INSERT INTO public.feature_flag
         (id, project_id, key, name, created_at, updated_at)
         VALUES ($1, $2, 'empty-name', '   ', NOW(), NOW())`,
        [flagIds[2], projectIds[0]],
      ),
      { code: "23514" },
      "flag names cannot be blank",
    );

    await pool.query(
      `INSERT INTO public.flag_environment_config
       (id, project_id, flag_id, environment_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, NOW(), NOW()),
              ($5, $2, $3, $6, NOW(), NOW())`,
      [configIds[0], projectIds[0], flagIds[0], environmentIds[0], configIds[1], environmentIds[1]],
    );
    const rolloutColumn = await pool.query(
      `SELECT data_type, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'flag_environment_config'
         AND column_name = 'rollout_percentage'`,
    );
    assert.equal(rolloutColumn.rows.length, 1);
    assert.equal(rolloutColumn.rows[0].data_type, "smallint");
    assert.equal(rolloutColumn.rows[0].is_nullable, "NO");
    assert.match(rolloutColumn.rows[0].column_default, /100/);

    const targetingColumn = await pool.query(
      `SELECT data_type, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'flag_environment_config'
         AND column_name = 'targeting'`,
    );
    assert.equal(targetingColumn.rows.length, 1);
    assert.equal(targetingColumn.rows[0].data_type, "jsonb");
    assert.equal(targetingColumn.rows[0].is_nullable, "NO");
    assert.match(targetingColumn.rows[0].column_default, /rules.*segments/);

    const defaultConfig = await pool.query(
      "SELECT enabled, rollout_percentage, targeting FROM public.flag_environment_config WHERE id = $1",
      [configIds[0]],
    );
    assert.equal(defaultConfig.rows[0].enabled, false, "new environment config must default to disabled");
    assert.equal(defaultConfig.rows[0].rollout_percentage, 100, "new environment config must default to 100% allocation");
    assert.deepEqual(defaultConfig.rows[0].targeting, { rules: [], segments: [] });

    await assert.rejects(
      () => pool.query(
        "UPDATE public.flag_environment_config SET targeting = $2::jsonb WHERE id = $1",
        [configIds[0], JSON.stringify({ rules: {}, segments: [] })],
      ),
      { code: "23514" },
      "the targeting document must contain rules and segments arrays",
    );

    await pool.query(
      "UPDATE public.flag_environment_config SET rollout_percentage = 0 WHERE id = $1",
      [configIds[0]],
    );
    await pool.query(
      "UPDATE public.flag_environment_config SET rollout_percentage = 100 WHERE id = $1",
      [configIds[0]],
    );
    await assert.rejects(
      () => pool.query(
        "UPDATE public.flag_environment_config SET rollout_percentage = 101 WHERE id = $1",
        [configIds[0]],
      ),
      { code: "23514" },
      "rollout percentage must be between 0 and 100",
    );

    await assert.rejects(
      () => pool.query(
        `INSERT INTO public.flag_environment_config
         (id, project_id, flag_id, environment_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, NOW(), NOW())`,
        [randomUUID(), projectIds[0], flagIds[0], environmentIds[0]],
      ),
      { code: "23505" },
      "only one config can exist for a flag/environment pair",
    );

    await assert.rejects(
      () => pool.query(
        `INSERT INTO public.flag_environment_config
         (id, project_id, flag_id, environment_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, NOW(), NOW())`,
        [randomUUID(), projectIds[0], flagIds[0], environmentIds[2]],
      ),
      { code: "23503" },
      "a flag cannot be configured against an environment from another project",
    );

    await assert.rejects(
      () => pool.query(
        `INSERT INTO public.flag_environment_config
         (id, project_id, flag_id, environment_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, NOW(), NOW())`,
        [randomUUID(), projectIds[1], flagIds[0], environmentIds[2]],
      ),
      { code: "23503" },
      "the config project must match its feature flag project",
    );

    await pool.query(
      "UPDATE public.feature_flag SET archived_at = NOW() WHERE id = $1",
      [flagIds[0]],
    );
    await assert.rejects(
      () => pool.query(
        `INSERT INTO public.feature_flag
         (id, project_id, key, name, created_at, updated_at)
         VALUES ($1, $2, 'checkout-v2', 'Reused archived key', NOW(), NOW())`,
        [flagIds[2], projectIds[0]],
      ),
      { code: "23505" },
      "archiving a flag must not release its project key",
    );

    await assert.rejects(
      () => pool.query("DELETE FROM public.feature_flag WHERE id = $1", [flagIds[0]]),
      (error) => {
        assert.equal(error.code, "23001", "flag delete should fail with a referential restriction violation");
        return true;
      },
      "a flag with environment configurations cannot be physically deleted",
    );
    await assert.rejects(
      () => pool.query("DELETE FROM public.environment WHERE id = $1", [environmentIds[0]]),
      (error) => {
        assert.equal(error.code, "23001", "environment delete should fail with a referential restriction violation");
        return true;
      },
      "an environment with flag configurations cannot be physically deleted",
    );
    await assert.rejects(
      () => pool.query("DELETE FROM public.project WHERE id = $1", [projectIds[1]]),
      (error) => {
        assert.equal(error.code, "23001", "project delete should fail with a referential restriction violation");
        return true;
      },
      "a project with flags cannot be physically deleted",
    );
  } finally {
    await pool.query(
      "DELETE FROM public.flag_environment_config WHERE project_id = ANY($1::uuid[])",
      [projectIds],
    ).catch(() => undefined);
    await pool.query(
      "DELETE FROM public.feature_flag WHERE project_id = ANY($1::uuid[])",
      [projectIds],
    ).catch(() => undefined);
    await pool.query(
      "DELETE FROM public.environment WHERE project_id = ANY($1::uuid[])",
      [projectIds],
    ).catch(() => undefined);
    await pool.query(
      "DELETE FROM public.project WHERE id = ANY($1::uuid[])",
      [projectIds],
    ).catch(() => undefined);
    await pool.query(
      'DELETE FROM auth.organization WHERE "id" = ANY($1::text[])',
      [organizationIds],
    ).catch(() => undefined);
    await pool.end();
  }
});
