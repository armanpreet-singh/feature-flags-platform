import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import test from "node:test";
import "dotenv/config";

test("experiment and variant schema enforces project ownership and stable model invariants", async () => {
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
  const flagIds = [randomUUID(), randomUUID()];
  const experimentIds = [randomUUID(), randomUUID(), randomUUID()];
  const variantIds = [randomUUID(), randomUUID(), randomUUID()];

  try {
    const tables = await pool.query(
      "SELECT to_regclass('public.experiment') AS experiment, to_regclass('public.experiment_variant') AS experiment_variant",
    );
    assert.ok(tables.rows[0].experiment, "experiment table must exist");
    assert.ok(tables.rows[0].experiment_variant, "experiment_variant table must exist");

    const constraints = await pool.query(
      `SELECT conname, contype, array_length(conkey, 1) AS column_count
       FROM pg_constraint
       WHERE conrelid IN (
         'public.experiment'::regclass,
         'public.experiment_variant'::regclass
       )`,
    );
    const byName = new Map(constraints.rows.map(row => [row.conname, row]));
    for (const name of [
      "experiment_project_key_key",
      "experiment_key_format_check",
      "experiment_name_non_empty_check",
      "experiment_status_check",
      "experiment_project_id_fkey",
      "experiment_flag_project_fkey",
      "experiment_variant_experiment_key_key",
      "experiment_variant_key_format_check",
      "experiment_variant_name_non_empty_check",
      "experiment_variant_payload_object_check",
      "experiment_variant_allocation_weight_check",
      "experiment_variant_experiment_id_fkey",
    ]) {
      assert.ok(byName.has(name), `Expected database constraint ${name}`);
    }
    assert.equal(byName.get("experiment_flag_project_fkey").column_count, 2);

    const controlIndex = await pool.query(
      `SELECT indexdef
       FROM pg_indexes
       WHERE schemaname = 'public'
         AND indexname = 'experiment_variant_one_control_per_experiment_key'`,
    );
    assert.equal(controlIndex.rows.length, 1, "one-control partial unique index must exist");
    assert.match(controlIndex.rows[0].indexdef, /UNIQUE INDEX/);
    assert.match(controlIndex.rows[0].indexdef, /WHERE\s+\(?is_control\)?/i);

    await pool.query(
      'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW()), ($4, $5, $6, NOW())',
      [
        organizationIds[0], "Experiment Schema Organization One", `exp-schema-one-${organizationIds[0]}`,
        organizationIds[1], "Experiment Schema Organization Two", `exp-schema-two-${organizationIds[1]}`,
      ],
    );

    await pool.query(
      `INSERT INTO public.project
       (id, organization_id, name, slug, created_at, updated_at)
       VALUES ($1, $2, 'Experiment Project One', $3, NOW(), NOW()),
              ($4, $5, 'Experiment Project Two', $6, NOW(), NOW())`,
      [
        projectIds[0], organizationIds[0], `experiment-one-${projectIds[0]}`,
        projectIds[1], organizationIds[1], `experiment-two-${projectIds[1]}`,
      ],
    );

    await pool.query(
      `INSERT INTO public.feature_flag
       (id, project_id, key, name, created_at, updated_at)
       VALUES ($1, $2, 'checkout-v2', 'Checkout v2', NOW(), NOW()),
              ($3, $4, 'checkout-v2', 'Checkout v2', NOW(), NOW())`,
      [flagIds[0], projectIds[0], flagIds[1], projectIds[1]],
    );

    await pool.query(
      `INSERT INTO public.experiment
       (id, project_id, flag_id, key, name, created_at, updated_at)
       VALUES ($1, $2, $3, 'checkout-study', 'Checkout study', NOW(), NOW()),
              ($4, $2, $3, 'checkout-followup', 'Checkout follow-up', NOW(), NOW()),
              ($5, $6, $7, 'checkout-study', 'Other project study', NOW(), NOW())`,
      [experimentIds[0], projectIds[0], flagIds[0], experimentIds[1], experimentIds[2], projectIds[1], flagIds[1]],
    );

    const defaults = await pool.query(
      "SELECT status FROM public.experiment WHERE id = $1",
      [experimentIds[0]],
    );
    assert.equal(defaults.rows[0].status, "draft", "experiments must start in draft");
    assert.equal(
      (await pool.query(
        "SELECT count(*)::int AS count FROM public.experiment WHERE flag_id = $1",
        [flagIds[0]],
      )).rows[0].count,
      2,
      "a flag may be referenced by multiple separately keyed experiments",
    );

    await assert.rejects(
      () => pool.query(
        `INSERT INTO public.experiment
         (id, project_id, flag_id, key, name, created_at, updated_at)
         VALUES ($1, $2, $3, 'checkout-study', 'Duplicate key', NOW(), NOW())`,
        [randomUUID(), projectIds[0], flagIds[0]],
      ),
      { code: "23505" },
      "experiment keys must be unique within a project",
    );

    await assert.rejects(
      () => pool.query(
        `INSERT INTO public.experiment
         (id, project_id, flag_id, key, name, created_at, updated_at)
         VALUES ($1, $2, $3, 'Invalid_Key', 'Invalid key', NOW(), NOW())`,
        [randomUUID(), projectIds[0], flagIds[0]],
      ),
      { code: "23514" },
      "experiment keys must be lowercase kebab-case",
    );

    await assert.rejects(
      () => pool.query(
        `INSERT INTO public.experiment
         (id, project_id, flag_id, key, name, created_at, updated_at)
         VALUES ($1, $2, $3, 'empty-name', '   ', NOW(), NOW())`,
        [randomUUID(), projectIds[0], flagIds[0]],
      ),
      { code: "23514" },
      "experiment names cannot be blank",
    );

    await assert.rejects(
      () => pool.query(
        "UPDATE public.experiment SET status = 'deleted' WHERE id = $1",
        [experimentIds[0]],
      ),
      { code: "23514" },
      "experiment status must be one of the persisted lifecycle states",
    );

    // Status is stored as a checked string to keep the initial model independent
    // from any future API/worker lifecycle implementation.
    for (const status of ["running", "paused", "completed", "archived", "draft"]) {
      await pool.query("UPDATE public.experiment SET status = $2 WHERE id = $1", [experimentIds[0], status]);
    }

    await assert.rejects(
      () => pool.query(
        `INSERT INTO public.experiment
         (id, project_id, flag_id, key, name, created_at, updated_at)
         VALUES ($1, $2, $3, 'wrong-project', 'Wrong project flag', NOW(), NOW())`,
        [randomUUID(), projectIds[0], flagIds[1]],
      ),
      { code: "23503" },
      "an experiment cannot reference a feature flag from another project",
    );

    await pool.query(
      `INSERT INTO public.experiment_variant
       (id, experiment_id, key, name, is_control, created_at, updated_at)
       VALUES ($1, $2, 'control', 'Control', TRUE, NOW(), NOW()),
              ($3, $2, 'treatment', 'Treatment', FALSE, NOW(), NOW())`,
      [variantIds[0], experimentIds[0], variantIds[1]],
    );

    const variantDefaults = await pool.query(
      "SELECT payload, is_control, allocation_weight FROM public.experiment_variant WHERE id = $1",
      [variantIds[0]],
    );
    assert.deepEqual(variantDefaults.rows[0].payload, {});
    assert.equal(variantDefaults.rows[0].is_control, true);
    assert.equal(variantDefaults.rows[0].allocation_weight, 0);

    await pool.query(
      "UPDATE public.experiment_variant SET allocation_weight = 5000 WHERE id = ANY($1::uuid[])",
      [[variantIds[0], variantIds[1]]],
    );
    const allocationTotal = await pool.query(
      "SELECT sum(allocation_weight)::int AS total FROM public.experiment_variant WHERE experiment_id = $1",
      [experimentIds[0]],
    );
    assert.equal(allocationTotal.rows[0].total, 10_000, "weights use 10,000 basis points for 100%");

    await assert.rejects(
      () => pool.query("UPDATE public.experiment_variant SET allocation_weight = 10001 WHERE id = $1", [variantIds[0]]),
      { code: "23514" },
      "allocation weight cannot exceed 10,000 basis points",
    );
    await assert.rejects(
      () => pool.query("UPDATE public.experiment_variant SET allocation_weight = -1 WHERE id = $1", [variantIds[0]]),
      { code: "23514" },
      "allocation weight cannot be negative",
    );

    await pool.query(
      `INSERT INTO public.experiment_variant
       (id, experiment_id, key, name, payload, is_control, created_at, updated_at)
       VALUES ($1, $2, 'control', 'Control for other study', '{"source":"other"}'::jsonb, TRUE, NOW(), NOW())`,
      [variantIds[2], experimentIds[1]],
    );

    await assert.rejects(
      () => pool.query(
        `INSERT INTO public.experiment_variant
         (id, experiment_id, key, name, is_control, created_at, updated_at)
         VALUES ($1, $2, 'another-control', 'Another control', TRUE, NOW(), NOW())`,
        [randomUUID(), experimentIds[0]],
      ),
      { code: "23505" },
      "an experiment may contain at most one control variant",
    );

    await assert.rejects(
      () => pool.query(
        `INSERT INTO public.experiment_variant
         (id, experiment_id, key, name, is_control, created_at, updated_at)
         VALUES ($1, $2, 'control', 'Duplicate key', FALSE, NOW(), NOW())`,
        [randomUUID(), experimentIds[0]],
      ),
      { code: "23505" },
      "variant keys must be unique within an experiment",
    );

    await assert.rejects(
      () => pool.query(
        `INSERT INTO public.experiment_variant
         (id, experiment_id, key, name, is_control, created_at, updated_at)
         VALUES ($1, $2, 'Invalid_Key', 'Invalid key', FALSE, NOW(), NOW())`,
        [randomUUID(), experimentIds[0]],
      ),
      { code: "23514" },
      "variant keys must be lowercase kebab-case",
    );

    await assert.rejects(
      () => pool.query(
        `INSERT INTO public.experiment_variant
         (id, experiment_id, key, name, is_control, created_at, updated_at)
         VALUES ($1, $2, 'empty-name', '   ', FALSE, NOW(), NOW())`,
        [randomUUID(), experimentIds[0]],
      ),
      { code: "23514" },
      "variant names cannot be blank",
    );

    await assert.rejects(
      () => pool.query(
        `INSERT INTO public.experiment_variant
         (id, experiment_id, key, name, payload, is_control, created_at, updated_at)
         VALUES ($1, $2, 'invalid-payload', 'Invalid payload', '"string"'::jsonb, FALSE, NOW(), NOW())`,
        [randomUUID(), experimentIds[0]],
      ),
      { code: "23514" },
      "variant payloads must be JSON objects",
    );

    await assert.rejects(
      () => pool.query(
        "DELETE FROM public.experiment WHERE id = $1",
        [experimentIds[0]],
      ),
      (error) => {
        assert.equal(error.code, "23001", "experiment delete should be blocked while variants exist");
        return true;
      },
      "variant rows must be retained with their experiment",
    );

    await assert.rejects(
      () => pool.query("DELETE FROM public.feature_flag WHERE id = $1", [flagIds[0]]),
      (error) => {
        assert.equal(error.code, "23001", "feature flag delete should be restricted while experiments reference it");
        return true;
      },
      "experiments retain their referenced feature flag",
    );
  } finally {
    await pool.query(
      "DELETE FROM public.experiment_variant WHERE experiment_id = ANY($1::uuid[])",
      [experimentIds],
    ).catch(() => undefined);
    await pool.query(
      "DELETE FROM public.experiment WHERE id = ANY($1::uuid[])",
      [experimentIds],
    ).catch(() => undefined);
    await pool.query(
      "DELETE FROM public.feature_flag WHERE project_id = ANY($1::uuid[])",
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
