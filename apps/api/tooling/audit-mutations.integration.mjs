import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import test from "node:test";
import "dotenv/config";

import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { AuditService } from "../dist/audit/audit.service.js";
import { EnvironmentService } from "../dist/environments/environment.service.js";
import { EvaluationCredentialService } from "../dist/evaluation/evaluation-credential.service.js";
import { FeatureFlagService } from "../dist/flags/feature-flag.service.js";
import { PrismaService } from "../dist/prisma/prisma.service.js";
import { ProjectService } from "../dist/projects/project.service.js";

test("management mutations record safe audit events atomically", async (t) => {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString, "DATABASE_URL must target disposable PostgreSQL");
  const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 5_000 });
  const organizationId = randomUUID();
  const userId = randomUUID();
  const principal = { subject: userId, email: "must-not-be-audit-actor@example.test", displayName: "Must Not Be Stored" };
  const outsider = { subject: randomUUID() };
  let app;
  let prisma;
  let audit;
  let projectId;
  let environmentId;
  let flagId;
  try {
    await pool.query(
      'INSERT INTO auth.organization ("id", "name", "slug", "createdAt") VALUES ($1, $2, $3, NOW())',
      [organizationId, "Audit mutation test", "audit-mutation-" + organizationId],
    );
    await pool.query(
      'INSERT INTO auth."user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES ($1, $2, $3, false, NOW(), NOW())',
      [userId, "Audit Actor", "audit-actor-" + userId + "@example.test"],
    );
    await pool.query(
      'INSERT INTO auth.member ("id", "organizationId", "userId", "role", "createdAt") VALUES ($1, $2, $3, $4, NOW())',
      [randomUUID(), organizationId, userId, "owner"],
    );

    app = await NestFactory.createApplicationContext(AppModule, { logger: false });
    prisma = app.get(PrismaService);
    audit = app.get(AuditService);
    const projects = app.get(ProjectService);
    const environments = app.get(EnvironmentService);
    const credentials = app.get(EvaluationCredentialService);
    const flags = app.get(FeatureFlagService);

    const project = await projects.createProject(principal, organizationId, {
      name: "Audit Project",
      slug: "audit-project-" + randomUUID().slice(0, 8),
      description: "do not store this description in snapshots",
    });
    projectId = project.id;
    let events = await prisma.auditEvent.findMany({ where: { organizationId }, orderBy: { occurredAt: "asc" } });
    assert.equal(events.length, 1);
    assert.equal(events[0].actorType, "user");
    assert.equal(events[0].actorId, userId);
    assert.equal(events[0].action, "project.created");
    assert.equal(events[0].resourceType, "project");
    assert.equal(events[0].resourceId, project.id);
    assert.equal(events[0].projectId, project.id);
    assert.equal(events[0].environmentId, null);
    assert.deepEqual(events[0].beforeState, null);
    assert.deepEqual(events[0].afterState, { name: "Audit Project", slug: project.slug, archivedAt: null });
    assert.equal(JSON.stringify(events[0]).includes(principal.email), false);
    assert.equal(JSON.stringify(events[0]).includes("do not store this description"), false);

    await projects.updateProject(principal, organizationId, project.id, {
      name: "Audit Project Updated",
      description: "sensitive free-form value deliberately excluded",
    });
    events = await prisma.auditEvent.findMany({ where: { organizationId }, orderBy: { occurredAt: "asc" } });
    assert.equal(events.length, 2);
    assert.equal(events[1].action, "project.updated");
    assert.deepEqual(events[1].beforeState, { name: "Audit Project", slug: project.slug, archivedAt: null });
    assert.deepEqual(events[1].afterState, { name: "Audit Project Updated", slug: project.slug, archivedAt: null });
    assert.deepEqual(events[1].metadata, { changedFields: ["name", "description"] });
    assert.equal(JSON.stringify(events[1]).includes("sensitive free-form value"), false);

    await projects.updateProject(principal, organizationId, project.id, { name: "Audit Project Updated" });
    assert.equal(await prisma.auditEvent.count({ where: { organizationId } }), 2, "no-op updates do not create audit entries");

    const environment = await environments.createEnvironment(principal, organizationId, project.id, {
      name: "Production",
      key: "production",
      description: "environment description excluded",
    });
    environmentId = environment.id;
    const environmentEvent = await prisma.auditEvent.findFirst({ where: { organizationId, resourceId: environment.id, action: "environment.created" } });
    assert.equal(environmentEvent?.action, "environment.created");
    assert.equal(environmentEvent?.projectId, project.id);
    assert.equal(environmentEvent?.environmentId, environment.id);
    assert.deepEqual(environmentEvent?.afterState, { name: "Production", key: "production", archivedAt: null });

    await environments.updateEnvironment(principal, organizationId, project.id, environment.id, {
      name: "Primary Production",
      description: "updated environment text excluded from audit",
    });
    const environmentUpdateEvent = await prisma.auditEvent.findFirst({
      where: { organizationId, resourceId: environment.id, action: "environment.updated" },
    });
    assert.deepEqual(environmentUpdateEvent?.beforeState, { name: "Production", key: "production", archivedAt: null });
    assert.deepEqual(environmentUpdateEvent?.afterState, { name: "Primary Production", key: "production", archivedAt: null });
    assert.deepEqual(environmentUpdateEvent?.metadata, { changedFields: ["name", "description"] });
    assert.equal(JSON.stringify(environmentUpdateEvent).includes("updated environment text"), false);

    const failingRecord = audit.record.bind(audit);
    audit.record = async () => { throw new Error("simulated credential audit insert failure"); };
    await assert.rejects(
      () => credentials.issue(principal, organizationId, project.id, environment.id, { name: "must-roll-back" }),
      /simulated credential audit insert failure/,
    );
    audit.record = failingRecord;
    assert.equal(await prisma.evaluationCredential.count({ where: { environmentId: environment.id } }), 0, "credential issuance rolls back when audit insertion fails");

    const issuedCredential = await credentials.issue(principal, organizationId, project.id, environment.id, {
      name: "Production SDK",
    });
    assert.match(issuedCredential.token, /^ff_eval_[A-Za-z0-9_-]{43}$/);
    const credentialEvent = await prisma.auditEvent.findFirst({
      where: { organizationId, resourceId: issuedCredential.id, action: "evaluation_credential.issued" },
    });
    assert.equal(credentialEvent?.actorId, userId);
    assert.equal(credentialEvent?.projectId, project.id);
    assert.equal(credentialEvent?.environmentId, environment.id);
    assert.deepEqual(credentialEvent?.afterState, { name: "Production SDK", revokedAt: null });
    assert.equal(JSON.stringify(credentialEvent).includes(issuedCredential.token), false, "one-time credential token is never audited");

    assert.equal(await credentials.revoke(principal, organizationId, project.id, environment.id, issuedCredential.id), true);
    assert.equal(await credentials.revoke(principal, organizationId, project.id, environment.id, issuedCredential.id), false, "credential revocation is idempotent");
    const revokedEvent = await prisma.auditEvent.findFirst({
      where: { organizationId, resourceId: issuedCredential.id, action: "evaluation_credential.revoked" },
    });
    assert.deepEqual(revokedEvent?.beforeState, { name: "Production SDK", revokedAt: null });
    assert.equal(typeof revokedEvent?.afterState?.revokedAt, "string");
    assert.equal(JSON.stringify(revokedEvent).includes(issuedCredential.token), false);

    const flag = await flags.createFlag(principal, organizationId, project.id, {
      key: "new-checkout",
      name: "New Checkout",
      description: "flag description excluded",
    });
    flagId = flag.id;
    const flagEvent = await prisma.auditEvent.findFirst({ where: { organizationId, resourceId: flag.id, action: "feature_flag.created" } });
    assert.equal(flagEvent?.action, "feature_flag.created");
    assert.deepEqual(flagEvent?.afterState, { key: "new-checkout", name: "New Checkout", archivedAt: null });

    await flags.updateFlag(principal, organizationId, project.id, flag.id, {
      name: "New Checkout Updated",
      description: "updated flag text excluded from audit",
    });
    const flagUpdateEvent = await prisma.auditEvent.findFirst({
      where: { organizationId, resourceId: flag.id, action: "feature_flag.updated" },
    });
    assert.deepEqual(flagUpdateEvent?.beforeState, { key: "new-checkout", name: "New Checkout", archivedAt: null });
    assert.deepEqual(flagUpdateEvent?.afterState, { key: "new-checkout", name: "New Checkout Updated", archivedAt: null });
    assert.deepEqual(flagUpdateEvent?.metadata, { changedFields: ["name", "description"] });
    assert.equal(JSON.stringify(flagUpdateEvent).includes("updated flag text"), false);

    const config = await flags.setEnvironmentConfiguration(principal, organizationId, project.id, flag.id, environment.id, {
      enabled: true,
      rolloutPercentage: 42,
      targeting: {
        rules: [{ match: "all", value: true, conditions: [{ attribute: "plan", operator: "equals", value: "SECRET_TARGET_VALUE" }] }],
        segments: [],
      },
    });
    assert.equal(config?.enabled, true);
    const configEvent = await prisma.auditEvent.findFirst({ where: { organizationId, resourceId: config.id } });
    assert.equal(configEvent?.action, "flag_environment_config.updated");
    assert.equal(configEvent?.projectId, project.id);
    assert.equal(configEvent?.environmentId, environment.id);
    assert.deepEqual(configEvent?.beforeState, { enabled: false, rolloutPercentage: 100, targetingConfigured: false });
    assert.deepEqual(configEvent?.afterState, { enabled: true, rolloutPercentage: 42, targetingConfigured: true });
    assert.equal(JSON.stringify(configEvent).includes("SECRET_TARGET_VALUE"), false);

    const staging = await environments.createEnvironment(principal, organizationId, project.id, {
      name: "Staging",
      key: "staging",
    });
    const newConfig = await flags.setEnvironmentConfiguration(principal, organizationId, project.id, flag.id, staging.id, {
      enabled: false,
      rolloutPercentage: 17,
    });
    const newConfigEvent = await prisma.auditEvent.findFirst({
      where: { organizationId, resourceId: newConfig.id },
    });
    assert.equal(newConfigEvent?.action, "flag_environment_config.created");
    assert.deepEqual(newConfigEvent?.afterState, { enabled: false, rolloutPercentage: 17, targetingConfigured: false });

    await flags.setEnvironmentConfiguration(principal, organizationId, project.id, flag.id, environment.id, { enabled: true });
    assert.equal(await prisma.auditEvent.count({ where: { organizationId, resourceId: config.id } }), 1, "unchanged configuration does not add an audit event");

    const eventCountBeforeDenied = await prisma.auditEvent.count({ where: { organizationId } });
    await assert.rejects(
      () => projects.updateProject(outsider, organizationId, project.id, { name: "Denied" }),
      (error) => error.getStatus?.() === 403,
    );
    assert.equal(await prisma.auditEvent.count({ where: { organizationId } }), eventCountBeforeDenied, "denied writes do not create audit events");

    const originalRecord = audit.record.bind(audit);
    audit.record = async () => { throw new Error("simulated audit insert failure"); };
    await assert.rejects(
      () => projects.updateProject(principal, organizationId, project.id, { name: "Must Roll Back" }),
      /simulated audit insert failure/,
    );
    audit.record = originalRecord;
    const unchangedProject = await prisma.project.findUnique({ where: { id: project.id } });
    assert.equal(unchangedProject?.name, "Audit Project Updated", "mutation rolls back when audit insertion fails");
    assert.equal(await prisma.auditEvent.count({ where: { organizationId } }), eventCountBeforeDenied, "failed audited transaction leaves no event");

    await environments.archiveEnvironment(principal, organizationId, project.id, environment.id);
    await environments.archiveEnvironment(principal, organizationId, project.id, environment.id);
    assert.equal(await prisma.auditEvent.count({ where: { organizationId, action: "environment.archived" } }), 1);

    await flags.archiveFlag(principal, organizationId, project.id, flag.id);
    await flags.archiveFlag(principal, organizationId, project.id, flag.id);
    assert.equal(await prisma.auditEvent.count({ where: { organizationId, action: "feature_flag.archived" } }), 1);

    await projects.archiveProject(principal, organizationId, project.id);
    await projects.archiveProject(principal, organizationId, project.id);
    assert.equal(await prisma.auditEvent.count({ where: { organizationId, action: "project.archived" } }), 1);
  } finally {
    if (prisma) {
      await prisma.auditEvent.deleteMany({ where: { organizationId } });
      if (projectId) {
        await prisma.flagEnvironmentConfig.deleteMany({ where: { projectId } });
        if (environmentId) await prisma.evaluationCredential.deleteMany({ where: { environmentId } });
        await prisma.featureFlag.deleteMany({ where: { projectId } });
        await prisma.environment.deleteMany({ where: { projectId } });
        await prisma.project.deleteMany({ where: { id: projectId } });
      }
    }
    await pool.query('DELETE FROM auth.member WHERE "userId" = $1', [userId]);
    await pool.query('DELETE FROM auth.organization WHERE "id" = $1', [organizationId]);
    await pool.query('DELETE FROM auth."user" WHERE "id" = $1', [userId]);
    await pool.end();
    if (app) await app.close();
  }
});
