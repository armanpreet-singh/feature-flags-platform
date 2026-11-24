import assert from "node:assert/strict";
import test from "node:test";
import { NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import {
  EvaluationCredentialService,
  hashEvaluationCredential,
} from "../dist/evaluation/evaluation-credential.service.js";

const ORG = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PROJECT = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ENV = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const CREDENTIAL = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const PRINCIPAL = { subject: "verified-user-123" };

function harness(options = {}) {
  const calls = {
    membership: [],
    environment: [],
    create: [],
    revokeFind: [],
    revokeUpdate: [],
    resolve: [],
    audit: [],
    transactions: 0,
  };
  const transaction = {
    evaluationCredential: {
      async create(args) {
        calls.create.push(args);
        if (options.databaseError) throw options.databaseError;
        return options.created ?? {
          id: CREDENTIAL,
          environmentId: ENV,
          name: "Production SDK",
          createdAt: new Date("2026-11-21T00:00:00.000Z"),
          revokedAt: null,
        };
      },
      async findFirst(args) {
        calls.revokeFind.push(args);
        if (options.databaseError) throw options.databaseError;
        if (options.revokedCount === 0) return null;
        return options.credential ?? {
          id: CREDENTIAL,
          name: "Production SDK",
          revokedAt: null,
        };
      },
      async update(args) {
        calls.revokeUpdate.push(args);
        if (options.databaseError) throw options.databaseError;
        return {
          id: CREDENTIAL,
          name: "Production SDK",
          revokedAt: args.data.revokedAt,
        };
      },
    },
  };
  const prisma = {
    async $transaction(callback) {
      calls.transactions += 1;
      return callback(transaction);
    },
    environment: {
      async findFirst(args) {
        calls.environment.push(args);
        if (options.databaseError) throw options.databaseError;
        return options.environment === undefined
          ? { id: ENV }
          : options.environment;
      },
    },
    evaluationCredential: {
      async findFirst(args) {
        calls.resolve.push(args);
        if (options.databaseError) throw options.databaseError;
        return options.resolved === undefined
          ? { environmentId: ENV }
          : options.resolved;
      },
    },
  };
  const membershipAuthorization = {
    async requirePermission(...args) {
      calls.membership.push(args);
      if (options.membershipError) throw options.membershipError;
      return { organizationId: ORG };
    },
  };
  const audit = {
    async record(_transaction, event) {
      calls.audit.push(event);
      if (options.auditError) throw options.auditError;
    },
  };
  return {
    calls,
    service: new EvaluationCredentialService(prisma, membershipAuthorization, audit),
  };
}
test("issues high-entropy environment credentials and persists only the SHA-256 hash", async () => {
  const { calls, service } = harness();
  const result = await service.issue(PRINCIPAL, ORG, PROJECT, ENV, { name: "Production SDK" });
  assert.match(result.token, /^ff_eval_[A-Za-z0-9_-]{43}$/);
  assert.equal(result.environmentId, ENV);
  assert.equal(result.name, "Production SDK");
  assert.deepEqual(calls.membership[0], [PRINCIPAL, ORG, "environment:update"]);
  assert.deepEqual(calls.environment[0].where, {
    id: ENV,
    projectId: PROJECT,
    archivedAt: null,
    project: { is: { organizationId: ORG, archivedAt: null } },
  });
  assert.equal(calls.create[0].data.environmentId, ENV);
  assert.equal(calls.create[0].data.tokenHash, hashEvaluationCredential(result.token));
  assert.equal(Object.hasOwn(calls.create[0].data, "token"), false);
  assert.equal(calls.transactions, 1);
  assert.equal(calls.audit[0].organizationId, ORG);
  assert.equal(calls.audit[0].projectId, PROJECT);
  assert.equal(calls.audit[0].environmentId, ENV);
  assert.equal(calls.audit[0].actor.id, PRINCIPAL.subject);
  assert.equal(calls.audit[0].action, "evaluation_credential.issued");
  assert.deepEqual(calls.audit[0].afterState, { name: "Production SDK", revokedAt: null });
  assert.equal(JSON.stringify(calls.audit[0]).includes(result.token), false);
  assert.equal(JSON.stringify(calls.audit[0]).includes(hashEvaluationCredential(result.token)), false);
});

test("requires environment:update and refuses missing environments", async () => {
  const denied = new Error("permission denied");
  const deniedHarness = harness({ membershipError: denied });
  await assert.rejects(
    () => deniedHarness.service.issue(PRINCIPAL, ORG, PROJECT, ENV, { name: "SDK" }),
    (error) => error === denied,
  );
  assert.equal(deniedHarness.calls.create.length, 0);

  const missing = harness({ environment: null });
  await assert.rejects(
    () => missing.service.issue(PRINCIPAL, ORG, PROJECT, ENV, { name: "SDK" }),
    (error) => error instanceof NotFoundException && error.getStatus() === 404,
  );
  assert.equal(missing.calls.create.length, 0);
});

test("strictly validates issuance input and route identifiers", async () => {
  for (const [project, input] of [
    [PROJECT, { name: " " }],
    [PROJECT, { name: "SDK", environmentId: ENV }],
    ["not-a-uuid", { name: "SDK" }],
  ]) {
    const h = harness();
    await assert.rejects(
      () => h.service.issue(PRINCIPAL, ORG, project, ENV, input),
      (error) => error.getStatus?.() === 400,
    );
    assert.equal(h.calls.create.length, 0);
  }
});

test("revocation is tenant/environment scoped, audited and idempotent", async () => {
  const h = harness();
  assert.equal(await h.service.revoke(PRINCIPAL, ORG, PROJECT, ENV, CREDENTIAL), true);
  const where = h.calls.revokeFind[0].where;
  assert.equal(where.environment.is.project.is.organizationId, ORG);
  assert.equal(where.environment.is.projectId, PROJECT);
  assert.equal(where.environmentId, ENV);
  assert.equal(where.revokedAt, null);
  assert.ok(h.calls.revokeUpdate[0].data.revokedAt instanceof Date);
  assert.equal(h.calls.audit[0].action, "evaluation_credential.revoked");
  assert.deepEqual(h.calls.audit[0].beforeState, { name: "Production SDK", revokedAt: null });
  assert.equal(typeof h.calls.audit[0].afterState.revokedAt, "string");
  assert.deepEqual(h.calls.audit[0].metadata, { changedFields: ["revokedAt"] });

  const repeated = harness({ revokedCount: 0 });
  assert.equal(await repeated.service.revoke(PRINCIPAL, ORG, PROJECT, ENV, CREDENTIAL), false);
  assert.equal(repeated.calls.audit.length, 0, "repeated revocation does not create a second event");
});

test("resolves only well-formed active credentials and their single environment", async () => {
  const token = "ff_eval_" + "A".repeat(43);
  const h = harness();
  assert.equal(await h.service.resolveEnvironmentId(token), ENV);
  assert.equal(h.calls.resolve[0].where.tokenHash, hashEvaluationCredential(token));
  assert.equal(h.calls.resolve[0].where.revokedAt, null);
  assert.equal(h.calls.resolve[0].where.environment.is.archivedAt, null);
  assert.equal(h.calls.resolve[0].where.environment.is.project.is.archivedAt, null);

  for (const value of [undefined, null, "management-jwt", "ff_eval_short", "ff_eval_" + "a".repeat(42)]) {
    assert.equal(await h.service.resolveEnvironmentId(value), null);
  }
  assert.equal(h.calls.resolve.length, 1);
});

test("credential lookup failures become a retryable service error, not unauthorized", async () => {
  const h = harness({ databaseError: new Error("database unavailable") });
  await assert.rejects(
    () => h.service.resolveEnvironmentId("ff_eval_" + "A".repeat(43)),
    (error) => {
      assert.ok(error instanceof ServiceUnavailableException);
      assert.equal(error.getStatus(), 503);
      assert.equal(error.message.includes("database unavailable"), false);
      return true;
    },
  );
});
