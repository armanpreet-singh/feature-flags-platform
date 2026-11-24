import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import test from "node:test";
import "dotenv/config";

test("audit event schema enforces tenant, actor, resource and snapshot invariants", async () => {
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
  const environmentIds = [randomUUID(), randomUUID()];

  const insertAuditEvent = async (overrides = {}) => {
    const value = {
      id: randomUUID(),
      organizationId: organizationIds[0],
      projectId: projectIds[0],
      environmentId: environmentIds[0],
      actorType: "user",
      actorId: "user-" + randomUUID(),
      action: "feature_flag.updated",
      resourceType: "feature_flag",
      resourceId: randomUUID(),
      requestId: "req-" + randomUUID(),
      beforeState: { enabled: false },
      afterState: { enabled: true },
      metadata: {},
      ...overrides,
    };
    const result = await pool.query(
      "INSERT INTO public.audit_event " +
      "(id, organization_id, project_id, environment_id, actor_type, actor_id, " +
      "action, resource_type, resource_id, request_id, before_state, after_state, metadata) " +
      "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, $13::jsonb) " +
      "RETURNING id, organization_id, project_id, environment_id, actor_type, actor_id, " +
      "action, resource_type, resource_id, request_id, occurred_at, before_state, after_state, metadata",
      [
        value.id,
        value.organizationId,
        value.projectId,
        value.environmentId,
        value.actorType,
        value.actorId,
        value.action,
        value.resourceType,
        value.resourceId,
        value.requestId,
        value.beforeState === null ? null : JSON.stringify(value.beforeState),
        value.afterState === null ? null : JSON.stringify(value.afterState),
        JSON.stringify(value.metadata),
      ],
    );
    return result.rows[0];
  };

  try {
    const table = await pool.query("SELECT to_regclass('public.audit_event') AS audit_event");
    assert.ok(table.rows[0].audit_event, "audit_event table must exist");

    const constraints = await pool.query(
      "SELECT conname, contype, array_length(conkey, 1) AS column_count " +
      "FROM pg_constraint WHERE conrelid = 'public.audit_event'::regclass",
    );
    const byName = new Map(constraints.rows.map(row => [row.conname, row]));
    for (const name of [
      "audit_event_organization_id_fkey",
      "audit_event_project_organization_fkey",
      "audit_event_environment_project_fkey",
      "audit_event_environment_requires_project_check",
      "audit_event_actor_type_check",
      "audit_event_actor_id_non_empty_check",
      "audit_event_action_format_check",
      "audit_event_resource_type_format_check",
      "audit_event_resource_id_non_empty_check",
      "audit_event_request_id_non_empty_check",
      "audit_event_before_state_object_check",
      "audit_event_after_state_object_check",
      "audit_event_metadata_object_check",
    ]) {
      assert.ok(byName.has(name), "Expected database constraint " + name);
    }
    assert.equal(byName.get("audit_event_project_organization_fkey").column_count, 2);
    assert.equal(byName.get("audit_event_environment_project_fkey").column_count, 2);

    const indexes = await pool.query(
      "SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'audit_event'",
    );
    const indexNames = new Set(indexes.rows.map(row => row.indexname));
    for (const name of [
      "audit_event_organization_occurred_idx",
      "audit_event_project_occurred_idx",
      "audit_event_resource_occurred_idx",
      "audit_event_actor_occurred_idx",
    ]) {
      assert.ok(indexNames.has(name), "Expected audit query index " + name);
    }

    await pool.query(
      'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW()), ($4, $5, $6, NOW())',
      [
        organizationIds[0],
        "Audit Schema Organization One",
        "audit-schema-one-" + organizationIds[0],
        organizationIds[1],
        "Audit Schema Organization Two",
        "audit-schema-two-" + organizationIds[1],
      ],
    );
    await pool.query(
      "INSERT INTO public.project (id, organization_id, name, slug, created_at, updated_at) " +
      "VALUES ($1, $2, 'Audit Project One', $3, NOW(), NOW()), " +
      "($4, $5, 'Audit Project Two', $6, NOW(), NOW())",
      [
        projectIds[0],
        organizationIds[0],
        "audit-project-one-" + projectIds[0],
        projectIds[1],
        organizationIds[1],
        "audit-project-two-" + projectIds[1],
      ],
    );
    await pool.query(
      "INSERT INTO public.environment (id, project_id, name, key, created_at, updated_at) " +
      "VALUES ($1, $2, 'Audit Development', 'development', NOW(), NOW()), " +
      "($3, $4, 'Audit Production', 'production', NOW(), NOW())",
      [environmentIds[0], projectIds[0], environmentIds[1], projectIds[1]],
    );

    const userEvent = await insertAuditEvent();
    assert.equal(userEvent.actor_type, "user");
    assert.equal(userEvent.project_id, projectIds[0]);
    assert.equal(userEvent.environment_id, environmentIds[0]);
    assert.deepEqual(userEvent.metadata, {});
    assert.deepEqual(userEvent.before_state, { enabled: false });
    assert.deepEqual(userEvent.after_state, { enabled: true });
    assert.ok(userEvent.occurred_at instanceof Date);

    const serviceEvent = await insertAuditEvent({
      id: randomUUID(),
      projectId: null,
      environmentId: null,
      actorType: "service",
      actorId: "analytics-maintenance",
      action: "project.reconciled",
      resourceType: "project",
      resourceId: projectIds[0],
      requestId: null,
      beforeState: null,
      afterState: null,
      metadata: { source: "scheduled_task" },
    });
    assert.equal(serviceEvent.actor_type, "service");
    assert.equal(serviceEvent.project_id, null);
    assert.equal(serviceEvent.environment_id, null);
    assert.deepEqual(serviceEvent.metadata, { source: "scheduled_task" });
    assert.equal(serviceEvent.before_state, null);
    assert.equal(serviceEvent.after_state, null);

    await assert.rejects(() => insertAuditEvent({ actorType: "robot" }), { code: "23514" });
    await assert.rejects(() => insertAuditEvent({ actorId: "   " }), { code: "23514" });
    await assert.rejects(() => insertAuditEvent({ action: "FeatureFlag Updated" }), { code: "23514" });
    await assert.rejects(() => insertAuditEvent({ resourceType: "FeatureFlag" }), { code: "23514" });
    await assert.rejects(() => insertAuditEvent({ resourceId: " " }), { code: "23514" });
    await assert.rejects(() => insertAuditEvent({ requestId: " " }), { code: "23514" });
    await assert.rejects(() => insertAuditEvent({ beforeState: ["not", "an", "object"] }), { code: "23514" });
    await assert.rejects(() => insertAuditEvent({ afterState: "not-an-object" }), { code: "23514" });
    await assert.rejects(() => insertAuditEvent({ metadata: ["not", "an", "object"] }), { code: "23514" });
    await assert.rejects(
      () => insertAuditEvent({ projectId: projectIds[1], environmentId: null }),
      { code: "23503" },
      "project context must belong to the event organization",
    );
    await assert.rejects(
      () => insertAuditEvent({ environmentId: environmentIds[1] }),
      { code: "23503" },
      "environment context must belong to the selected project",
    );
    await assert.rejects(
      () => insertAuditEvent({ projectId: null, environmentId: environmentIds[0] }),
      { code: "23514" },
      "an environment context requires a project context",
    );
    await assert.rejects(
      () => insertAuditEvent({
        organizationId: "missing-" + randomUUID(),
        projectId: null,
        environmentId: null,
      }),
      { code: "23503" },
      "audit records must reference a canonical Better Auth organization",
    );

    const rows = await pool.query(
      "SELECT count(*)::int AS count FROM public.audit_event WHERE organization_id = $1",
      [organizationIds[0]],
    );
    assert.equal(rows.rows[0].count, 2, "only valid audit events should persist");
  } finally {
    await pool.query(
      "DELETE FROM public.audit_event WHERE organization_id = ANY($1::text[])",
      [organizationIds],
    );
    await pool.query(
      "DELETE FROM public.environment WHERE id = ANY($1::uuid[])",
      [environmentIds],
    );
    await pool.query(
      "DELETE FROM public.project WHERE id = ANY($1::uuid[])",
      [projectIds],
    );
    await pool.query(
      'DELETE FROM auth.organization WHERE "id" = ANY($1::text[])',
      [organizationIds],
    );
    await pool.end();
  }
});
