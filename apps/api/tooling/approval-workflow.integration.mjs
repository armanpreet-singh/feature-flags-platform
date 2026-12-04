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
import { ApprovalExpiryScheduler } from "../dist/approvals/approval-expiry-scheduler.service.js";

test("flag configuration approval supports configurable independent administrator quorums", async (t) => {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString, "DATABASE_URL must target disposable PostgreSQL");

  const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 5_000 });
  const keyPair = await generateKeyPair("EdDSA");
  const publicJwk = {
    ...(await exportJWK(keyPair.publicKey)),
    kid: "approval-workflow-test-key",
    alg: "EdDSA",
    use: "sig",
    key_ops: ["verify"],
  };
  const jwksServer = createServer((request, response) => {
    if (request.method !== "GET" || request.url !== "/api/auth/jwks") {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ keys: [publicJwk] }));
  });

  const organizationIds = [randomUUID(), randomUUID()];
  const users = {
    owner: randomUUID(),
    secondOwner: randomUUID(),
    admin: randomUUID(),
    secondAdmin: randomUUID(),
    member: randomUUID(),
    secondMember: randomUUID(),
    secondOrganizationOwner: randomUUID(),
    outsider: randomUUID(),
  };
  let app;
  let prisma;
  let apiOrigin;
  let projectId;
  let environmentId;
  let flagId;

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
        organizationIds[0], "Approval Org A", "approval-org-a-" + organizationIds[0],
        organizationIds[1], "Approval Org B", "approval-org-b-" + organizationIds[1],
      ],
    );
    for (const [role, userId] of Object.entries(users)) {
      await pool.query(
        'INSERT INTO auth."user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES ($1, $2, $3, false, NOW(), NOW())',
        [userId, "Approval " + role, "approval-" + role + "-" + userId + "@example.test"],
      );
    }
    const memberships = [
      [users.owner, organizationIds[0], "owner"],
      [users.secondOwner, organizationIds[0], "owner"],
      [users.admin, organizationIds[0], "admin"],
      [users.secondAdmin, organizationIds[0], "admin"],
      [users.member, organizationIds[0], "member"],
      [users.secondMember, organizationIds[0], "member"],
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

    const project = await prisma.project.create({
      data: {
        organizationId: organizationIds[0],
        name: "Approval Project",
        slug: "approval-project-" + randomUUID().slice(0, 8),
      },
    });
    projectId = project.id;
    const environment = await prisma.environment.create({
      data: { projectId, name: "Production", key: "production" },
    });
    environmentId = environment.id;
    const flag = await prisma.featureFlag.create({
      data: { projectId, key: "approval-demo", name: "Approval demo" },
    });
    flagId = flag.id;

    async function token(subject) {
      return new SignJWT({})
        .setProtectedHeader({ alg: "EdDSA", kid: "approval-workflow-test-key" })
        .setIssuer(authOrigin)
        .setAudience("feature-flags-api")
        .setSubject(subject)
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(keyPair.privateKey);
    }
    const tokens = {
      owner: await token(users.owner),
      secondOwner: await token(users.secondOwner),
      admin: await token(users.admin),
      secondAdmin: await token(users.secondAdmin),
      member: await token(users.member),
      secondMember: await token(users.secondMember),
      secondOrganizationOwner: await token(users.secondOrganizationOwner),
      outsider: await token(users.outsider),
    };

    async function request(method, path, bearer, body) {
      const headers = {};
      if (bearer) headers.authorization = "Bearer " + bearer;
      if (body !== undefined) headers["content-type"] = "application/json";
      return fetch(apiOrigin + path, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    }

    const configurationPath =
      "/organizations/" + organizationIds[0] +
      "/projects/" + projectId +
      "/flags/" + flagId +
      "/environments/" + environmentId;
    const approvalsPath = "/organizations/" + organizationIds[0] + "/approval-requests";
    const otherTenantApprovalsPath = "/organizations/" + organizationIds[1] + "/approval-requests";
    const policyPath = approvalsPath + "/policy";
    const delegationsPath = "/organizations/" + organizationIds[0] + "/approval-delegations";

    let initialApprovalId;
    await t.test("submission is pending and does not mutate evaluation configuration", async () => {
      assert.equal((await request("PATCH", configurationPath, tokens.member, { enabled: true })).status, 403);
      const memberInbox = await request("GET", approvalsPath, tokens.member);
      assert.equal(memberInbox.status, 200);
      assert.deepEqual((await memberInbox.json()).requests, [],
        "a member sees no organization-wide approval history without a request-specific snapshot");
      assert.equal((await request("GET", approvalsPath, tokens.outsider)).status, 403);
      assert.equal((await request("GET", approvalsPath, tokens.owner)).status, 200);

      const targeting = {
        rules: [{
          conditions: [{ attribute: "plan", operator: "equals", value: "PRIVATE_TARGET_VALUE" }],
          match: "all",
          value: true,
        }],
        segments: [],
      };
      const submitted = await request("PATCH", configurationPath, tokens.owner, {
        enabled: true,
        rolloutPercentage: 45,
        targeting,
      });
      assert.equal(submitted.status, 202);
      const approval = await submitted.json();
      assert.equal(approval.status, "pending");
      assert.equal(
        Date.parse(approval.expiresAt) - Date.parse(approval.createdAt),
        7 * 24 * 60 * 60 * 1000,
        "new approval requests receive the fixed seven-day lifetime",
      );
      assert.equal(approval.expiredAt, null);
      assert.equal(approval.requestedBy, users.owner);
      assert.equal(approval.decidedBy, null);
      assert.deepEqual(approval.requestedState, {
        enabled: true,
        rolloutPercentage: 45,
        targeting,
      });
      assert.equal(
        await prisma.flagEnvironmentConfig.count({ where: { flagId, environmentId } }),
        0,
        "request submission must not apply the proposed configuration",
      );
      assert.equal(
        await prisma.approvalRequest.count({ where: { id: approval.id, status: "pending" } }),
        1,
      );
      const requestEvent = await prisma.auditEvent.findFirst({
        where: { organizationId: organizationIds[0], action: "approval.requested", resourceId: approval.id },
      });
      assert.deepEqual(requestEvent?.afterState, {
        operation: "flag_environment_config.update",
        status: "pending",
        requestedBy: users.owner,
      });
      assert.deepEqual(requestEvent?.metadata, { changedFields: ["enabled", "rolloutPercentage", "targeting"] });
      assert.equal(JSON.stringify(requestEvent).includes("PRIVATE_TARGET_VALUE"), false);

      const listed = await request("GET", approvalsPath + "?status=pending", tokens.admin);
      assert.equal(listed.status, 200);
      const listBody = await listed.json();
      assert.equal(listBody.requests.length, 1);
      assert.equal(listBody.requests[0].id, approval.id);

      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/approve", tokens.owner)).status,
        409,
        "requester must not approve their own change",
      );
      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/reject", tokens.owner)).status,
        409,
        "requester must not reject their own change",
      );
      assert.equal(
        (await request("PATCH", configurationPath, tokens.admin, { enabled: false })).status,
        409,
        "only one pending request may exist for a flag/environment target",
      );
      assert.equal(
        (await request("GET", otherTenantApprovalsPath, tokens.secondOrganizationOwner)).status,
        200,
      );
      const foreignList = await (await request("GET", otherTenantApprovalsPath, tokens.secondOrganizationOwner)).json();
      assert.equal(foreignList.requests.length, 0);
      assert.equal(
        (await request("POST", otherTenantApprovalsPath + "/" + approval.id + "/approve", tokens.secondOrganizationOwner)).status,
        404,
        "an approval request is not addressable from another organization",
      );
      initialApprovalId = approval.id;
    });

    await t.test("approval, configuration write and audit events roll back together", async () => {
        const approvalId = initialApprovalId;
        assert.ok(approvalId);

        await pool.query(`
          CREATE OR REPLACE FUNCTION public.fail_approval_audit_for_test()
          RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN
            IF NEW.action = 'approval.approved' THEN
              RAISE EXCEPTION 'forced approval audit failure';
            END IF;
            RETURN NEW;
          END $$;
        `);
        await pool.query(`
          CREATE TRIGGER fail_approval_audit_for_test
          BEFORE INSERT ON public.audit_event
          FOR EACH ROW EXECUTE FUNCTION public.fail_approval_audit_for_test()
        `);
        try {
          const failed = await request(
            "POST",
            approvalsPath + "/" + approvalId + "/approve",
            tokens.admin,
          );
          assert.equal(failed.status, 500);
          assert.equal(
            await prisma.flagEnvironmentConfig.count({ where: { flagId, environmentId } }),
            0,
            "failed audit insert must roll back the configuration mutation",
          );
          assert.equal(
            await prisma.approvalRequest.count({ where: { id: approvalId, status: "pending" } }),
            1,
            "failed audit insert must leave the approval pending",
          );
          assert.equal(
            await prisma.auditEvent.count({ where: { organizationId: organizationIds[0], action: "approval.approved", resourceId: approvalId } }),
            0,
          );
        } finally {
          await pool.query("DROP TRIGGER IF EXISTS fail_approval_audit_for_test ON public.audit_event");
          await pool.query("DROP FUNCTION IF EXISTS public.fail_approval_audit_for_test()");
        }

        const approvedResponse = await request(
          "POST",
          approvalsPath + "/" + approvalId + "/approve",
          tokens.admin,
        );
        assert.equal(approvedResponse.status, 200);
        const approved = await approvedResponse.json();
        assert.equal(approved.approvalRequest.status, "approved");
        assert.equal(approved.approvalRequest.decidedBy, users.admin);
        assert.equal(approved.configuration.enabled, true);
        assert.equal(approved.configuration.rolloutPercentage, 45);
        assert.deepEqual(approved.configuration.targeting, {
          rules: [{
            conditions: [{ attribute: "plan", operator: "equals", value: "PRIVATE_TARGET_VALUE" }],
            match: "all",
            value: true,
          }],
          segments: [],
        });
        const configurationEvent = await prisma.auditEvent.findFirst({
          where: { organizationId: organizationIds[0], resourceType: "flag_environment_config", resourceId: approved.configuration.id },
        });
        assert.deepEqual(configurationEvent?.beforeState, null);
        assert.deepEqual(configurationEvent?.afterState, {
          enabled: true,
          rolloutPercentage: 45,
          targetingConfigured: true,
        });
        assert.equal(JSON.stringify(configurationEvent).includes("PRIVATE_TARGET_VALUE"), false);
        assert.equal(
          await prisma.auditEvent.count({ where: { organizationId: organizationIds[0], action: "approval.approved", resourceId: approvalId } }),
          1,
        );
    });

    await t.test("rejected proposals do not mutate configuration and decisions are one-shot", async () => {
      const submitted = await request("PATCH", configurationPath, tokens.owner, { enabled: false });
      assert.equal(submitted.status, 202);
      const approval = await submitted.json();
      const rejected = await request("POST", approvalsPath + "/" + approval.id + "/reject", tokens.admin);
      assert.equal(rejected.status, 200);
      const rejectedBody = await rejected.json();
      assert.equal(rejectedBody.status, "rejected");
      assert.equal(rejectedBody.decidedBy, users.admin);
      const config = await prisma.flagEnvironmentConfig.findUnique({
        where: { flagId_environmentId: { flagId, environmentId } },
      });
      assert.equal(config?.enabled, true);
      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/approve", tokens.owner)).status,
        409,
      );
      assert.equal(
        await prisma.auditEvent.count({ where: { organizationId: organizationIds[0], action: "approval.rejected", resourceId: approval.id } }),
        1,
      );
    });

    await t.test("approval is refused when the underlying configuration changes after submission", async () => {
      const submitted = await request("PATCH", configurationPath, tokens.owner, { rolloutPercentage: 25 });
      assert.equal(submitted.status, 202);
      const approval = await submitted.json();
      await prisma.flagEnvironmentConfig.update({
        where: { flagId_environmentId: { flagId, environmentId } },
        data: { rolloutPercentage: 75 },
      });
      const stale = await request("POST", approvalsPath + "/" + approval.id + "/approve", tokens.secondAdmin);
      assert.equal(stale.status, 409);
      assert.equal(
        await prisma.approvalRequest.count({ where: { id: approval.id, status: "pending" } }),
        1,
      );
      await request("POST", approvalsPath + "/" + approval.id + "/reject", tokens.admin);
    });

    await t.test("approval policy is owner-managed, bounded and requires enough independent approvers", async () => {
      const current = await request("GET", policyPath, tokens.owner);
      assert.equal(current.status, 200);
      const currentPolicy = await current.json();
      assert.equal(currentPolicy.requiredApprovals, 1);
      assert.equal(currentPolicy.requestExpiryDays, 7);
      assert.equal((await request("GET", policyPath, tokens.admin)).status, 200);
      assert.equal((await request("GET", policyPath, tokens.member)).status, 403);
      assert.equal(
        (await request("PATCH", policyPath, tokens.admin, { requiredApprovals: 2 })).status,
        403,
        "admins may decide approvals but only owners may change the organization policy",
      );
      assert.equal(
        (await request("PATCH", policyPath, tokens.secondOrganizationOwner, { requiredApprovals: 2 })).status,
        403,
        "a user who owns another organization cannot change this organization's policy",
      );
      assert.equal((await request("PATCH", policyPath, tokens.owner, {})).status, 400);
      assert.equal(
        (await request("PATCH", policyPath, tokens.owner, {
          requiredApprovals: 0,
          requestExpiryDays: 31,
        })).status,
        400,
        "quorum and expiry bounds must reject invalid lower/upper values",
      );
      assert.equal(
        (await request("PATCH", policyPath, tokens.owner, { requestExpiryDays: 1.5 })).status,
        400,
        "request expiry must be a whole number of days",
      );
      assert.equal(
        (await request("PATCH", policyPath, tokens.owner, { requiredApprovals: 5 })).status,
        409,
        "policy must not demand more approvers than the organization can supply",
      );

      await prisma.approvalPolicy.upsert({
        where: { organizationId: organizationIds[0] },
        create: { organizationId: organizationIds[0] },
        update: {},
      });
      await assert.rejects(
        pool.query(
          'UPDATE public.approval_policy SET request_expiry_days = 31 WHERE organization_id = $1',
          [organizationIds[0]],
        ),
        (error) => error?.code === "23514" &&
          error?.constraint === "approval_policy_request_expiry_days_check",
        "PostgreSQL must enforce the expiry-day bound independently of API validation",
      );
    });

    await t.test("organization expiry policy is captured by new requests and never rewrites pending deadlines", async () => {
      const firstFlag = await prisma.featureFlag.create({
        data: {
          projectId,
          key: "approval-expiry-policy-first-" + randomUUID().slice(0, 8),
          name: "Approval expiry policy first",
        },
      });
      const firstConfigurationPath = configurationPath.replace(flagId, firstFlag.id);
      const firstSubmission = await request("PATCH", firstConfigurationPath, tokens.owner, { rolloutPercentage: 31 });
      assert.equal(firstSubmission.status, 202);
      const firstApproval = await firstSubmission.json();
      assert.equal(
        Date.parse(firstApproval.expiresAt) - Date.parse(firstApproval.createdAt),
        7 * 24 * 60 * 60 * 1000,
        "requests created without an organization policy row retain the seven-day default",
      );

      try {
        const updatedPolicy = await request("PATCH", policyPath, tokens.owner, {
          requiredApprovals: 2,
          requestExpiryDays: 14,
        });
        assert.equal(updatedPolicy.status, 200);
        const policyBody = await updatedPolicy.json();
        assert.equal(policyBody.requiredApprovals, 2);
        assert.equal(policyBody.requestExpiryDays, 14);
        const expiryAudit = await prisma.auditEvent.findFirst({
          where: { organizationId: organizationIds[0], action: "approval.policy.updated" },
          orderBy: { occurredAt: "desc" },
        });
        assert.deepEqual(expiryAudit?.beforeState, {
          requiredApprovals: 1,
          requestExpiryDays: 7,
          approvalDelegationEnabled: false,
        });
        assert.deepEqual(expiryAudit?.afterState, {
          requiredApprovals: 2,
          requestExpiryDays: 14,
          approvalDelegationEnabled: false,
        });
        const preserved = await prisma.approvalRequest.findUnique({
          where: { id: firstApproval.id },
          select: { expiresAt: true },
        });
        assert.equal(
          preserved?.expiresAt.toISOString(),
          firstApproval.expiresAt,
          "changing policy must not rewrite an existing request's deadline",
        );

        const secondFlag = await prisma.featureFlag.create({
          data: {
            projectId,
            key: "approval-expiry-policy-second-" + randomUUID().slice(0, 8),
            name: "Approval expiry policy second",
          },
        });
        const secondConfigurationPath = configurationPath.replace(flagId, secondFlag.id);
        const secondSubmission = await request("PATCH", secondConfigurationPath, tokens.owner, { rolloutPercentage: 32 });
        assert.equal(secondSubmission.status, 202);
        const secondApproval = await secondSubmission.json();
        assert.equal(
          Date.parse(secondApproval.expiresAt) - Date.parse(secondApproval.createdAt),
          14 * 24 * 60 * 60 * 1000,
          "subsequent requests use the updated fourteen-day lifetime",
        );
      } finally {
        // Restore shared approval policy state even when an assertion above fails.
        await prisma.approvalPolicy.update({
          where: { organizationId: organizationIds[0] },
          data: { requestExpiryDays: 7 },
        });
      }
      const restored = await prisma.approvalPolicy.findUnique({
        where: { organizationId: organizationIds[0] },
      });
      assert.equal(restored?.requestExpiryDays, 7);
    });

    await t.test("quorum is snapshotted, records distinct votes and applies only at threshold", async () => {
      const submitted = await request("PATCH", configurationPath, tokens.owner, { rolloutPercentage: 60 });
      assert.equal(submitted.status, 202);
      const approval = await submitted.json();
      assert.equal(approval.status, "pending");
      assert.equal(approval.requiredApprovals, 2);
      assert.equal(approval.approvalCount, 0);
      const firstVoteResponse = await request(
        "POST",
        approvalsPath + "/" + approval.id + "/approve",
        tokens.admin,
      );
      assert.equal(firstVoteResponse.status, 200);
      const firstVote = await firstVoteResponse.json();
      assert.equal(firstVote.approvalRequest.status, "pending");
      assert.equal(firstVote.approvalRequest.approvalCount, 1);
      assert.deepEqual(firstVote.progress, {
        approvalsReceived: 1,
        approvalsRequired: 2,
        complete: false,
      });
      const unchanged = await prisma.flagEnvironmentConfig.findUnique({
        where: { flagId_environmentId: { flagId, environmentId } },
      });
      assert.equal(unchanged?.rolloutPercentage, 75, "one vote must not apply configuration");
      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/approve", tokens.admin)).status,
        409,
        "one administrator cannot cast multiple votes",
      );
      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/approve", tokens.owner)).status,
        409,
        "the requester cannot count as an approver",
      );

      const changedPolicy = await request("PATCH", policyPath, tokens.owner, { requiredApprovals: 1 });
      assert.equal(changedPolicy.status, 200);
      const secondVoteResponse = await request(
        "POST",
        approvalsPath + "/" + approval.id + "/approve",
        tokens.secondAdmin,
      );
      assert.equal(secondVoteResponse.status, 200);
      const finalVote = await secondVoteResponse.json();
      assert.equal(finalVote.approvalRequest.status, "approved");
      assert.equal(finalVote.approvalRequest.requiredApprovals, 2);
      assert.equal(finalVote.approvalRequest.approvalCount, 2);
      assert.deepEqual(finalVote.progress, {
        approvalsReceived: 2,
        approvalsRequired: 2,
        complete: true,
      });
      assert.equal(finalVote.configuration.rolloutPercentage, 60);
      assert.equal(
        await prisma.approvalDecision.count({
          where: { approvalRequestId: approval.id, decision: "approved" },
        }),
        2,
      );
      assert.equal(
        await prisma.auditEvent.count({
          where: { organizationId: organizationIds[0], action: "approval.vote_recorded", resourceId: approval.id },
        }),
        2,
        "each distinct vote must be independently auditable",
      );
    });

    await t.test("a rejection vetoes a quorum request without applying configuration", async () => {
      const policy = await request("PATCH", policyPath, tokens.owner, { requiredApprovals: 2 });
      assert.equal(policy.status, 200);
      const submitted = await request("PATCH", configurationPath, tokens.owner, { enabled: false });
      assert.equal(submitted.status, 202);
      const approval = await submitted.json();
      const rejected = await request("POST", approvalsPath + "/" + approval.id + "/reject", tokens.admin);
      assert.equal(rejected.status, 200);
      const result = await rejected.json();
      assert.equal(result.status, "rejected");
      assert.equal(result.requiredApprovals, 2);
      assert.equal(
        await prisma.approvalDecision.count({ where: { approvalRequestId: approval.id } }),
        1,
      );
      const configuration = await prisma.flagEnvironmentConfig.findUnique({
        where: { flagId_environmentId: { flagId, environmentId } },
      });
      assert.equal(configuration?.enabled, true);
      await request("PATCH", policyPath, tokens.owner, { requiredApprovals: 1 });
    });

    await t.test("requester can cancel a pending approval without applying configuration or erasing votes", async () => {
      const policy = await request("PATCH", policyPath, tokens.owner, { requiredApprovals: 2 });
      assert.equal(policy.status, 200);

      const before = await prisma.flagEnvironmentConfig.findUnique({
        where: { flagId_environmentId: { flagId, environmentId } },
      });
      const submitted = await request("PATCH", configurationPath, tokens.owner, { rolloutPercentage: 42 });
      assert.equal(submitted.status, 202);
      const approval = await submitted.json();

      assert.equal(
        (await request(
          "POST",
          otherTenantApprovalsPath + "/" + approval.id + "/cancel",
          tokens.secondOrganizationOwner,
        )).status,
        404,
        "an owner in another organization cannot observe or cancel this request",
      );

      await assert.rejects(
        pool.query(
          'UPDATE public.approval_request SET status = \'cancelled\' WHERE id = $1',
          [approval.id],
        ),
        (error) => error?.constraint === "approval_request_decision_state_check",
        "the database must reject cancellation without explicit requester and timestamp metadata",
      );

      await assert.rejects(
        pool.query(
          'UPDATE public.approval_request SET requested_by = $2 WHERE id = $1',
          [approval.id, users.secondAdmin],
        ),
        (error) => error?.code === "23514",
        "the original requester must be immutable at the database boundary",
      );

      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/cancel", tokens.secondAdmin)).status,
        403,
        "another eligible approver cannot cancel a request they did not create",
      );
      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/cancel", tokens.member)).status,
        403,
        "a member without flag:update cannot cancel an approval",
      );

      const vote = await request("POST", approvalsPath + "/" + approval.id + "/approve", tokens.admin);
      assert.equal(vote.status, 200);
      assert.equal((await vote.json()).approvalRequest.approvalCount, 1);

      const cancelledResponse = await request(
        "POST",
        approvalsPath + "/" + approval.id + "/cancel",
        tokens.owner,
      );
      assert.equal(cancelledResponse.status, 200);
      const cancelled = await cancelledResponse.json();
      assert.equal(cancelled.status, "cancelled");
      assert.equal(cancelled.cancelledBy, users.owner);
      assert.ok(cancelled.cancelledAt);
      assert.equal(cancelled.decidedBy, null);
      assert.equal(cancelled.decidedAt, null);
      assert.equal(cancelled.approvalCount, 1);

      const after = await prisma.flagEnvironmentConfig.findUnique({
        where: { flagId_environmentId: { flagId, environmentId } },
      });
      assert.equal(after?.rolloutPercentage, before?.rolloutPercentage);
      assert.equal(after?.enabled, before?.enabled);
      assert.equal(
        await prisma.approvalDecision.count({ where: { approvalRequestId: approval.id } }),
        1,
        "cancellation retains prior votes as an immutable audit trail",
      );
      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/approve", tokens.secondAdmin)).status,
        409,
      );
      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/reject", tokens.secondAdmin)).status,
        409,
      );
      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/cancel", tokens.owner)).status,
        409,
      );
      assert.equal(
        await prisma.auditEvent.count({
          where: { organizationId: organizationIds[0], action: "approval.cancelled", resourceId: approval.id },
        }),
        1,
      );

      const cancelledPage = await request("GET", approvalsPath + "?status=cancelled", tokens.admin);
      assert.equal(cancelledPage.status, 200);
      assert.ok((await cancelledPage.json()).requests.some((item) => item.id === approval.id));

      const replacement = await request("PATCH", configurationPath, tokens.owner, { rolloutPercentage: 43 });
      assert.equal(replacement.status, 202, "a cancelled request releases the pending-target uniqueness slot");
      const replacementApproval = await replacement.json();
      assert.equal(
        (await request("POST", approvalsPath + "/" + replacementApproval.id + "/cancel", tokens.owner)).status,
        200,
      );
      await request("PATCH", policyPath, tokens.owner, { requiredApprovals: 1 });
    });

    await t.test("a failed cancellation audit insert rolls back the cancelled state", async () => {
      const submitted = await request("PATCH", configurationPath, tokens.owner, { rolloutPercentage: 44 });
      assert.equal(submitted.status, 202);
      const approval = await submitted.json();

      await pool.query(`
        CREATE OR REPLACE FUNCTION public.fail_approval_cancel_audit_for_test()
        RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.action = 'approval.cancelled' THEN
            RAISE EXCEPTION 'forced approval cancellation audit failure';
          END IF;
          RETURN NEW;
        END $$
      `);
      await pool.query(`
        CREATE TRIGGER fail_approval_cancel_audit_for_test
        BEFORE INSERT ON public.audit_event
        FOR EACH ROW EXECUTE FUNCTION public.fail_approval_cancel_audit_for_test()
      `);
      try {
        const failed = await request("POST", approvalsPath + "/" + approval.id + "/cancel", tokens.owner);
        assert.equal(failed.status, 500);
        const retained = await prisma.approvalRequest.findUnique({ where: { id: approval.id } });
        assert.equal(retained?.status, "pending");
        assert.equal(retained?.cancelledBy, null);
        assert.equal(retained?.cancelledAt, null);
        assert.equal(
          await prisma.auditEvent.count({
            where: { organizationId: organizationIds[0], action: "approval.cancelled", resourceId: approval.id },
          }),
          0,
        );
      } finally {
        await pool.query("DROP TRIGGER IF EXISTS fail_approval_cancel_audit_for_test ON public.audit_event");
        await pool.query("DROP FUNCTION IF EXISTS public.fail_approval_cancel_audit_for_test()");
      }

      const cancelled = await request("POST", approvalsPath + "/" + approval.id + "/cancel", tokens.owner);
      assert.equal(cancelled.status, 200);
    });

    await t.test("due approval requests expire once, retain votes and release the pending target", async () => {
      await prisma.approvalPolicy.update({
        where: { organizationId: organizationIds[0] },
        data: { requiredApprovals: 2 },
      });
      const before = await prisma.flagEnvironmentConfig.findUnique({
        where: { flagId_environmentId: { flagId, environmentId } },
      });
      const submitted = await request("PATCH", configurationPath, tokens.owner, { rolloutPercentage: 48 });
      assert.equal(submitted.status, 202);
      const approval = await submitted.json();

      const firstVote = await request("POST", approvalsPath + "/" + approval.id + "/approve", tokens.admin);
      assert.equal(firstVote.status, 200);
      assert.equal((await firstVote.json()).approvalRequest.approvalCount, 1);
      await pool.query(
        'UPDATE public.approval_request SET expires_at = created_at + INTERVAL \'1 millisecond\' WHERE id = $1',
        [approval.id],
      );
      await new Promise((resolve) => setTimeout(resolve, 10));

      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/approve", tokens.secondAdmin)).status,
        409,
        "an approval vote after the expiry deadline must not be recorded",
      );
      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/reject", tokens.secondAdmin)).status,
        409,
        "an approver cannot reject a request after the expiry deadline",
      );
      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/cancel", tokens.owner)).status,
        409,
        "the requester cannot cancel after the expiry deadline, even before the sweep",
      );
      assert.equal(
        await prisma.approvalDecision.count({ where: { approvalRequestId: approval.id } }),
        1,
        "a post-expiry decision attempt must not create another vote",
      );

      const expiryScheduler = app.get(ApprovalExpiryScheduler);
      const sweepResults = await Promise.all([
        expiryScheduler.expireDueRequests(),
        expiryScheduler.expireDueRequests(),
      ]);
      assert.equal(sweepResults.reduce((sum, value) => sum + value, 0), 1);
      assert.equal(await expiryScheduler.expireDueRequests(), 0, "a repeated sweep must be idempotent");

      const expired = await prisma.approvalRequest.findUnique({ where: { id: approval.id } });
      assert.equal(expired?.status, "expired");
      assert.ok(expired?.expiredAt);
      assert.equal(expired?.decidedBy, null);
      assert.equal(expired?.decidedAt, null);
      assert.equal(expired?.cancelledBy, null);
      assert.equal(expired?.cancelledAt, null);
      assert.equal(
        await prisma.approvalDecision.count({ where: { approvalRequestId: approval.id } }),
        1,
        "expiry retains prior approval votes",
      );
      assert.equal(
        await prisma.auditEvent.count({
          where: { organizationId: organizationIds[0], action: "approval.expired", resourceId: approval.id },
        }),
        1,
        "one expiry audit event is recorded",
      );
      const expiryEvent = await prisma.auditEvent.findFirst({
        where: { organizationId: organizationIds[0], action: "approval.expired", resourceId: approval.id },
      });
      assert.equal(expiryEvent?.actorType, "service");
      assert.equal(expiryEvent?.actorId, "approval-expiry-sweeper");

      const after = await prisma.flagEnvironmentConfig.findUnique({
        where: { flagId_environmentId: { flagId, environmentId } },
      });
      assert.equal(after?.rolloutPercentage, before?.rolloutPercentage);
      assert.equal(after?.enabled, before?.enabled);

      const expiredPage = await request("GET", approvalsPath + "?status=expired", tokens.admin);
      assert.equal(expiredPage.status, 200);
      const expiredBody = await expiredPage.json();
      const listed = expiredBody.requests.find((item) => item.id === approval.id);
      assert.equal(listed?.status, "expired");
      assert.ok(listed?.expiredAt);
      assert.ok(listed?.expiresAt);
      // The deadline checks above exercise approve/reject/cancel before the
      // sweeper. Once expired, the persisted terminal state is asserted here;
      // avoid burning the shared principal's intentionally bounded rate limit
      // with duplicate terminal-state requests already covered by prior tests.

      const replacement = await request("PATCH", configurationPath, tokens.owner, { rolloutPercentage: 49 });
      assert.equal(replacement.status, 202, "expiry releases the pending-target uniqueness slot");
      const replacementApproval = await replacement.json();
      assert.equal(
        (await request("POST", approvalsPath + "/" + replacementApproval.id + "/cancel", tokens.owner)).status,
        200,
      );
      await request("PATCH", policyPath, tokens.owner, { requiredApprovals: 1 });
    });

    await t.test("a failed expiry audit insert rolls back the expired state", async () => {
      const submitted = await request("PATCH", configurationPath, tokens.owner, { rolloutPercentage: 50 });
      assert.equal(submitted.status, 202);
      const approval = await submitted.json();
      await pool.query(
        'UPDATE public.approval_request SET expires_at = created_at + INTERVAL \'1 millisecond\' WHERE id = $1',
        [approval.id],
      );
      await new Promise((resolve) => setTimeout(resolve, 10));

      await pool.query(`
        CREATE OR REPLACE FUNCTION public.fail_approval_expiry_audit_for_test()
        RETURNS trigger LANGUAGE plpgsql
        AS 'BEGIN
          IF NEW.action = ''approval.expired'' THEN
            RAISE EXCEPTION ''forced approval expiry audit failure'';
          END IF;
          RETURN NEW;
        END;'
      `);
      await pool.query(`
        CREATE TRIGGER fail_approval_expiry_audit_for_test
        BEFORE INSERT ON public.audit_event
        FOR EACH ROW EXECUTE FUNCTION public.fail_approval_expiry_audit_for_test()
      `);
      const expiryScheduler = app.get(ApprovalExpiryScheduler);
      try {
        await assert.rejects(expiryScheduler.expireDueRequests());
        const retained = await prisma.approvalRequest.findUnique({ where: { id: approval.id } });
        assert.equal(retained?.status, "pending");
        assert.equal(retained?.expiredAt, null);
        assert.equal(
          await prisma.auditEvent.count({
            where: { organizationId: organizationIds[0], action: "approval.expired", resourceId: approval.id },
          }),
          0,
        );
      } finally {
        await pool.query("DROP TRIGGER IF EXISTS fail_approval_expiry_audit_for_test ON public.audit_event");
        await pool.query("DROP FUNCTION IF EXISTS public.fail_approval_expiry_audit_for_test()");
      }

      assert.equal(await expiryScheduler.expireDueRequests(), 1);
      const expired = await prisma.approvalRequest.findUnique({ where: { id: approval.id } });
      assert.equal(expired?.status, "expired");
      assert.ok(expired?.expiredAt);
    });


    await t.test("approval delegation is owner-managed, opt-in, tenant-scoped and explicitly accepted", async () => {
      const current = await request("GET", policyPath, tokens.owner);
      assert.equal(current.status, 200);
      assert.equal((await current.json()).approvalDelegationEnabled, false);

      assert.equal(
        (await request("PATCH", policyPath, tokens.admin, { approvalDelegationEnabled: true })).status,
        403,
        "only organization owners can enable delegation",
      );
      assert.equal(
        (await request("POST", delegationsPath, tokens.member, { delegateSubject: users.secondMember })).status,
        403,
        "members cannot create grants",
      );
      assert.equal(
        (await request("POST", delegationsPath, tokens.owner, { delegateSubject: users.member })).status,
        409,
        "delegation is disabled until the owner opts in",
      );

      const enabled = await request("PATCH", policyPath, tokens.secondOwner, { approvalDelegationEnabled: true });
      assert.equal(enabled.status, 200);
      assert.equal((await enabled.json()).approvalDelegationEnabled, true);

      assert.equal(
        (await request("POST", delegationsPath, tokens.owner, { delegateSubject: users.owner })).status,
        400,
        "self-delegation is rejected",
      );
      assert.equal(
        (await request("POST", delegationsPath, tokens.owner, {
          delegateSubject: users.member,
          durationDays: 31,
        })).status,
        400,
        "grant duration is capped at 30 days",
      );
      assert.equal(
        (await request("POST", delegationsPath, tokens.owner, {
          delegateSubject: users.member,
          durationDays: 1.5,
        })).status,
        400,
        "grant duration must be an integer",
      );
      assert.equal(
        (await request("POST", delegationsPath, tokens.owner, {
          delegateSubject: users.secondOrganizationOwner,
        })).status,
        404,
        "a member of another organization is not an eligible delegate",
      );
      assert.equal(
        (await request("POST", delegationsPath, tokens.owner, {
          delegateSubject: users.outsider,
        })).status,
        404,
        "a non-member cannot be a delegate",
      );

      await pool.query(`
        CREATE OR REPLACE FUNCTION public.fail_approval_delegation_create_audit_for_test()
        RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.action = 'approval.delegation.created' THEN
            RAISE EXCEPTION 'forced approval delegation create audit failure';
          END IF;
          RETURN NEW;
        END $$
      `);
      await pool.query(`
        CREATE TRIGGER fail_approval_delegation_create_audit_for_test
        BEFORE INSERT ON public.audit_event
        FOR EACH ROW EXECUTE FUNCTION public.fail_approval_delegation_create_audit_for_test()
      `);
      try {
        const failedCreate = await request("POST", delegationsPath, tokens.owner, {
          delegateSubject: users.member,
        });
        assert.equal(failedCreate.status, 500);
        assert.equal(
          await prisma.approvalDelegation.count({
            where: { organizationId: organizationIds[0], delegatorSubject: users.owner, delegateSubject: users.member },
          }),
          0,
          "a failed grant audit rolls the inserted grant back",
        );
      } finally {
        await pool.query("DROP TRIGGER IF EXISTS fail_approval_delegation_create_audit_for_test ON public.audit_event");
        await pool.query("DROP FUNCTION IF EXISTS public.fail_approval_delegation_create_audit_for_test()");
      }

      const created = await request("POST", delegationsPath, tokens.owner, {
        delegateSubject: users.member,
      });
      assert.equal(created.status, 201);
      const grant = await created.json();
      assert.equal(grant.status, "pending");
      assert.equal(grant.delegatorSubject, users.owner);
      assert.equal(grant.delegateSubject, users.member);
      assert.equal(grant.durationDays, 30);
      assert.equal(Date.parse(grant.expiresAt) - Date.parse(grant.createdAt), 30 * 24 * 60 * 60 * 1000);

      assert.equal(
        (await request("POST", delegationsPath + "/" + grant.id + "/accept", tokens.owner)).status,
        403,
        "only the intended delegate can accept",
      );
      assert.equal(
        (await request("POST", delegationsPath + "/" + grant.id + "/accept", tokens.secondAdmin)).status,
        403,
        "another organization admin cannot accept",
      );
      assert.equal(
        (await request("POST", delegationsPath + "/" + grant.id + "/revoke", tokens.admin)).status,
        403,
        "an admin cannot revoke another person's grant",
      );

      await pool.query(`
        CREATE OR REPLACE FUNCTION public.fail_approval_delegation_accept_audit_for_test()
        RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.action = 'approval.delegation.accepted' THEN
            RAISE EXCEPTION 'forced approval delegation accept audit failure';
          END IF;
          RETURN NEW;
        END $$
      `);
      await pool.query(`
        CREATE TRIGGER fail_approval_delegation_accept_audit_for_test
        BEFORE INSERT ON public.audit_event
        FOR EACH ROW EXECUTE FUNCTION public.fail_approval_delegation_accept_audit_for_test()
      `);
      try {
        const failedAccept = await request("POST", delegationsPath + "/" + grant.id + "/accept", tokens.member);
        assert.equal(failedAccept.status, 500);
        const retainedGrant = await prisma.approvalDelegation.findUnique({ where: { id: grant.id } });
        assert.equal(retainedGrant?.status, "pending");
        assert.equal(retainedGrant?.acceptedAt, null);
        assert.equal(
          await prisma.auditEvent.count({
            where: { organizationId: organizationIds[0], action: "approval.delegation.accepted", resourceId: grant.id },
          }),
          0,
        );
      } finally {
        await pool.query("DROP TRIGGER IF EXISTS fail_approval_delegation_accept_audit_for_test ON public.audit_event");
        await pool.query("DROP FUNCTION IF EXISTS public.fail_approval_delegation_accept_audit_for_test()");
      }

      const accepted = await request("POST", delegationsPath + "/" + grant.id + "/accept", tokens.member);
      assert.equal(accepted.status, 200);
      assert.equal((await accepted.json()).status, "active");
      assert.equal(
        (await request("POST", delegationsPath + "/" + grant.id + "/accept", tokens.member)).status,
        409,
        "grant acceptance is one-shot",
      );
      assert.equal(
        (await request("POST", delegationsPath, tokens.admin, { delegateSubject: users.member })).status,
        409,
        "an active incoming grant reserves the delegate's incoming slot",
      );
      assert.equal(
        (await request("POST", delegationsPath, tokens.owner, { delegateSubject: users.secondMember })).status,
        409,
        "an active outgoing grant reserves the delegator's outgoing slot",
      );

      const ownGrantList = await request("GET", delegationsPath, tokens.member);
      assert.equal(ownGrantList.status, 200);
      const ownGrants = await ownGrantList.json();
      assert.ok(ownGrants.delegations.some((item) => item.id === grant.id));
      assert.equal(
        (await request("GET", "/organizations/" + organizationIds[1] + "/approval-delegations", tokens.secondOrganizationOwner)).status,
        200,
        "organization membership is scoped to the route organization",
      );

      const adminGrant = await request("POST", delegationsPath, tokens.admin, {
        delegateSubject: users.secondMember,
        durationDays: 3,
      });
      assert.equal(adminGrant.status, 201);
      const secondGrant = await adminGrant.json();
      assert.equal(secondGrant.durationDays, 3);
      await pool.query(`
        CREATE OR REPLACE FUNCTION public.fail_approval_delegation_revoke_audit_for_test()
        RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.action = 'approval.delegation.revoked' THEN
            RAISE EXCEPTION 'forced approval delegation revoke audit failure';
          END IF;
          RETURN NEW;
        END $$
      `);
      await pool.query(`
        CREATE TRIGGER fail_approval_delegation_revoke_audit_for_test
        BEFORE INSERT ON public.audit_event
        FOR EACH ROW EXECUTE FUNCTION public.fail_approval_delegation_revoke_audit_for_test()
      `);
      try {
        const failedRevoke = await request("POST", delegationsPath + "/" + secondGrant.id + "/revoke", tokens.owner);
        assert.equal(failedRevoke.status, 500);
        const retainedGrant = await prisma.approvalDelegation.findUnique({ where: { id: secondGrant.id } });
        assert.equal(retainedGrant?.status, "pending");
        assert.equal(retainedGrant?.revokedAt, null);
      } finally {
        await pool.query("DROP TRIGGER IF EXISTS fail_approval_delegation_revoke_audit_for_test ON public.audit_event");
        await pool.query("DROP FUNCTION IF EXISTS public.fail_approval_delegation_revoke_audit_for_test()");
      }

      const ownerRevocation = await request("POST", delegationsPath + "/" + secondGrant.id + "/revoke", tokens.owner);
      assert.equal(ownerRevocation.status, 200, "an organization owner may revoke an admin grant");
      assert.equal((await ownerRevocation.json()).status, "revoked");
    });

    await t.test("expired grants are audited lazily and release incoming/outgoing slots", async () => {
      const first = await request("POST", delegationsPath, tokens.admin, {
        delegateSubject: users.secondMember,
        durationDays: 1,
      });
      assert.equal(first.status, 201);
      const firstGrant = await first.json();
      await pool.query(
        `UPDATE public.approval_delegation SET "expires_at" = "created_at" + INTERVAL '1 millisecond' WHERE "id" = $1`,
        [firstGrant.id],
      );
      await new Promise((resolve) => setTimeout(resolve, 10));

      const replacement = await request("POST", delegationsPath, tokens.admin, {
        delegateSubject: users.secondMember,
        durationDays: 2,
      });
      assert.equal(replacement.status, 201, "an expired grant no longer occupies either slot");
      const replacementGrant = await replacement.json();
      const expired = await prisma.approvalDelegation.findUnique({ where: { id: firstGrant.id } });
      assert.equal(expired?.status, "expired");
      assert.ok(expired?.expiredAt);
      assert.equal(
        await prisma.auditEvent.count({
          where: {
            organizationId: organizationIds[0],
            action: "approval.delegation.expired",
            resourceId: firstGrant.id,
          },
        }),
        1,
      );
      const expiryEvent = await prisma.auditEvent.findFirst({
        where: {
          organizationId: organizationIds[0],
          action: "approval.delegation.expired",
          resourceId: firstGrant.id,
        },
      });
      assert.equal(expiryEvent?.actorType, "service");
      assert.equal(expiryEvent?.actorId, "approval-delegation-expiry");
      assert.equal(
        (await request("POST", delegationsPath + "/" + replacementGrant.id + "/revoke", tokens.admin)).status,
        200,
      );
    });

    await t.test("requester cannot use their own outgoing delegation to vote on their request", async () => {
      const submitted = await request("PATCH", configurationPath, tokens.owner, { rolloutPercentage: 60 });
      assert.equal(submitted.status, 202);
      const approval = await submitted.json();
      assert.equal(
        await prisma.approvalRequestApprover.count({
          where: { approvalRequestId: approval.id, approverSubject: users.member },
        }),
        0,
        "a delegated approver whose grantor is the requester must not be snapshotted",
      );
      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/approve", tokens.member)).status,
        403,
        "the requester's delegate cannot stand in for the requester",
      );
      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/reject", tokens.secondAdmin)).status,
        200,
      );
    });

    await t.test("delegated votes use the delegate's identity, snapshot quorum and preserve one-person-one-vote", async () => {
      const policy = await request("PATCH", policyPath, tokens.secondOwner, {
        requiredApprovals: 2,
        approvalDelegationEnabled: true,
      });
      assert.equal(policy.status, 200);

      const submitted = await request("PATCH", configurationPath, tokens.admin, { rolloutPercentage: 61 });
      assert.equal(submitted.status, 202);
      const approval = await submitted.json();
      assert.equal(approval.requiredApprovals, 2);

      const snapshot = await prisma.approvalRequestApprover.findMany({
        where: { approvalRequestId: approval.id },
        orderBy: { approverSubject: "asc" },
      });
      assert.ok(snapshot.some((row) =>
        row.approverSubject === users.owner && row.source === "direct",
      ));
      assert.ok(snapshot.some((row) =>
        row.approverSubject === users.secondAdmin && row.source === "direct",
      ));
      const delegatedSnapshot = snapshot.find((row) => row.approverSubject === users.member);
      assert.equal(delegatedSnapshot?.source, "delegated");
      assert.equal(delegatedSnapshot?.delegatorSubject, users.owner);
      assert.equal(delegatedSnapshot?.delegationId !== null, true);
      assert.equal(approval.approverSnapshotCreatedAt, undefined, "internal snapshot metadata is not part of the public response");

      const delegatedInbox = await request("GET", approvalsPath + "?status=pending", tokens.member);
      assert.equal(delegatedInbox.status, 200);
      assert.ok((await delegatedInbox.json()).requests.some((item) => item.id === approval.id),
        "a delegate sees only the request whose immutable snapshot authorizes them");

      const delegatedVote = await request("POST", approvalsPath + "/" + approval.id + "/approve", tokens.member);
      assert.equal(delegatedVote.status, 200);
      const delegatedBody = await delegatedVote.json();
      assert.equal(delegatedBody.approvalRequest.approvalCount, 1);
      assert.equal(delegatedBody.progress.complete, false);
      const recorded = await prisma.approvalDecision.findUnique({
        where: {
          approvalRequestId_actorId: {
            approvalRequestId: approval.id,
            actorId: users.member,
          },
        },
      });
      assert.equal(recorded?.actorId, users.member, "the delegate is recorded as the actual human actor");
      assert.equal(recorded?.delegationId, delegatedSnapshot?.delegationId);
      assert.equal(recorded?.delegatorSubject, users.owner);
      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/approve", tokens.member)).status,
        409,
        "the same human cannot contribute a second vote",
      );

      const directVote = await request("POST", approvalsPath + "/" + approval.id + "/approve", tokens.owner);
      assert.equal(directVote.status, 200);
      const completed = await directVote.json();
      assert.equal(completed.approvalRequest.status, "approved");
      assert.equal(completed.approvalRequest.approvalCount, 2);
      assert.equal(completed.approvalRequest.requiredApprovals, 2);
      const delegatedVoteEvent = await prisma.auditEvent.findFirst({
        where: {
          organizationId: organizationIds[0],
          action: "approval.vote_recorded",
          resourceId: approval.id,
          actorId: users.member,
        },
      });
      assert.equal(delegatedVoteEvent?.metadata?.decisionSource, "delegated");
      assert.equal(delegatedVoteEvent?.metadata?.delegatorSubject, users.owner);
    });

    await t.test("revocation blocks uncast delegated votes on pending requests without rewriting snapshots", async () => {
      const submitted = await request("PATCH", configurationPath, tokens.secondAdmin, { rolloutPercentage: 62 });
      assert.equal(submitted.status, 202);
      const approval = await submitted.json();
      const snapshotBefore = await prisma.approvalRequestApprover.findUnique({
        where: {
          approvalRequestId_approverSubject: {
            approvalRequestId: approval.id,
            approverSubject: users.member,
          },
        },
      });
      assert.ok(snapshotBefore?.delegationId);

      const revoked = await request("POST", delegationsPath + "/" + snapshotBefore.delegationId + "/revoke", tokens.owner);
      assert.equal(revoked.status, 200);
      assert.equal((await revoked.json()).status, "revoked");

      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/approve", tokens.member)).status,
        403,
        "a revoked delegation cannot authorize an uncast vote",
      );
      assert.equal(
        await prisma.approvalDecision.count({ where: { approvalRequestId: approval.id } }),
        0,
      );
      const snapshotAfter = await prisma.approvalRequestApprover.findUnique({
        where: {
          approvalRequestId_approverSubject: {
            approvalRequestId: approval.id,
            approverSubject: users.member,
          },
        },
      });
      assert.equal(snapshotAfter?.delegationId, snapshotBefore?.delegationId);
      assert.equal(snapshotAfter?.delegatorSubject, users.owner);

      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/approve", tokens.admin)).status,
        200,
        "a direct eligible voter can still decide the pending request",
      );
      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/approve", tokens.owner)).status,
        200,
        "the immutable quorum is completed by a second direct voter",
      );
    });

    await t.test("member role does not gain global approval decision permission or retroactive votes", async () => {
      const submitted = await request("PATCH", configurationPath, tokens.owner, { rolloutPercentage: 63 });
      assert.equal(submitted.status, 202);
      const approval = await submitted.json();
      const memberRows = await prisma.approvalRequestApprover.findMany({
        where: { approvalRequestId: approval.id },
      });
      assert.equal(memberRows.some((row) => row.approverSubject === users.member), false,
        "a revoked delegate is not snapshotted on a newly created request");
      assert.equal(
        (await request("POST", approvalsPath + "/" + approval.id + "/approve", tokens.member)).status,
        403,
        "the member route is only a transport gate; service-level snapshot authorization still denies the vote",
      );
      await request("POST", approvalsPath + "/" + approval.id + "/reject", tokens.secondOwner);

      const oldRequest = await request("PATCH", configurationPath, tokens.owner, { rolloutPercentage: 64 });
      assert.equal(oldRequest.status, 202);
      const oldApproval = await oldRequest.json();
      assert.equal(
        await prisma.approvalRequestApprover.count({
          where: { approvalRequestId: oldApproval.id, approverSubject: users.member },
        }),
        0,
      );

      const newGrantResponse = await request("POST", delegationsPath, tokens.owner, {
        delegateSubject: users.member,
        durationDays: 7,
      });
      assert.equal(newGrantResponse.status, 201);
      const newGrant = await newGrantResponse.json();
      assert.equal(
        (await request("POST", delegationsPath + "/" + newGrant.id + "/accept", tokens.member)).status,
        200,
      );
      const noRetroactive = await request("POST", approvalsPath + "/" + oldApproval.id + "/approve", tokens.member);
      assert.equal(noRetroactive.status, 403, "a grant accepted after submission does not amend the request snapshot");
      assert.equal(
        (await request("POST", approvalsPath + "/" + oldApproval.id + "/reject", tokens.secondOwner)).status,
        200,
      );

      const beforeDisable = await request("PATCH", configurationPath, tokens.admin, { rolloutPercentage: 65 });
      assert.equal(beforeDisable.status, 202);
      const beforeDisableApproval = await beforeDisable.json();
      const delegatedSnapshot = await prisma.approvalRequestApprover.findUnique({
        where: {
          approvalRequestId_approverSubject: {
            approvalRequestId: beforeDisableApproval.id,
            approverSubject: users.member,
          },
        },
      });
      assert.equal(delegatedSnapshot?.source, "delegated");

      const disabled = await request("PATCH", policyPath, tokens.secondOwner, {
        approvalDelegationEnabled: false,
      });
      assert.equal(disabled.status, 200);
      assert.equal((await disabled.json()).approvalDelegationEnabled, false);
      const retainedSnapshot = await prisma.approvalRequestApprover.findUnique({
        where: {
          approvalRequestId_approverSubject: {
            approvalRequestId: beforeDisableApproval.id,
            approverSubject: users.member,
          },
        },
      });
      assert.equal(retainedSnapshot?.delegationId, delegatedSnapshot?.delegationId,
        "turning the organization opt-in off does not rewrite existing request snapshots");
      await pool.query(
        'UPDATE auth.member SET "role" = $1 WHERE "organizationId" = $2 AND "userId" = $3',
        ["member", organizationIds[0], users.owner],
      );
      assert.equal(
        (await request("POST", approvalsPath + "/" + beforeDisableApproval.id + "/approve", tokens.member)).status,
        403,
        "a delegate cannot vote after the grantor loses owner/admin role",
      );
      await pool.query(
        'UPDATE auth.member SET "role" = $1 WHERE "organizationId" = $2 AND "userId" = $3',
        ["owner", organizationIds[0], users.owner],
      );

      assert.equal(
        (await request("POST", approvalsPath + "/" + beforeDisableApproval.id + "/approve", tokens.member)).status,
        200,
        "a snapshot created before opt-out remains valid while its grant is active",
      );
      assert.equal(
        (await request("POST", approvalsPath + "/" + beforeDisableApproval.id + "/approve", tokens.owner)).status,
        200,
      );

      const afterDisable = await request("PATCH", configurationPath, tokens.owner, { rolloutPercentage: 66 });
      assert.equal(afterDisable.status, 202);
      const afterDisableApproval = await afterDisable.json();
      assert.equal(
        await prisma.approvalRequestApprover.count({
          where: { approvalRequestId: afterDisableApproval.id, approverSubject: users.member },
        }),
        0,
        "future request snapshots exclude delegates while the organization opt-in is disabled",
      );
      assert.equal(
        (await request("POST", approvalsPath + "/" + afterDisableApproval.id + "/approve", tokens.member)).status,
        403,
      );
      assert.equal(
        (await request("POST", approvalsPath + "/" + afterDisableApproval.id + "/reject", tokens.secondOwner)).status,
        200,
      );
      assert.equal(
        (await request("POST", delegationsPath + "/" + newGrant.id + "/revoke", tokens.owner)).status,
        200,
      );
    });

  } finally {
    if (app) await app.close();
    await pool.query(
      'DELETE FROM public.approval_request WHERE "organization_id" = ANY($1::text[])',
      [organizationIds],
    );
    await pool.query(
      'DELETE FROM public.approval_delegation WHERE "organization_id" = ANY($1::text[])',
      [organizationIds],
    );
    await pool.query(
      'DELETE FROM public.approval_policy WHERE "organization_id" = ANY($1::text[])',
      [organizationIds],
    );
    await pool.query(
      'DELETE FROM public.audit_event WHERE "organization_id" = ANY($1::text[])',
      [organizationIds],
    );
    if (projectId) {
      await pool.query('DELETE FROM public.flag_environment_config WHERE "project_id" = $1', [projectId]);
      await pool.query('DELETE FROM public.feature_flag WHERE "project_id" = $1', [projectId]);
      await pool.query('DELETE FROM public.environment WHERE "project_id" = $1', [projectId]);
      await pool.query('DELETE FROM public.project WHERE "id" = $1', [projectId]);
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
      [Object.values(users)],
    );
    await pool.end();
    await new Promise((resolve) => jwksServer.close(resolve));
  }
});
