import { createHash } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";
import { parseEvaluationTargetingConfiguration } from "@feature-flags/contracts/evaluation";
import { z } from "zod";

import { Prisma } from "../generated/prisma/client.js";
import { AuditService, userAuditActor, type AuditSnapshot } from "../audit/audit.service.js";
import { EvaluationEventStreamService } from "../evaluation/evaluation-event-stream.service.js";
import { MembershipAuthorizationService, parseOrganizationRoles } from "../organizations/membership-authorization.service.js";
import { retrySerializableTransaction } from "../prisma/serializable-transaction.js";
import { PrismaService } from "../prisma/prisma.service.js";

const uuidSchema = z.string().uuid();
const pageMax = 100;
const requestConfigurationSchema = z.object({
  enabled: z.boolean().optional(),
  rolloutPercentage: z.number().int().min(0).max(100).optional(),
  targeting: z.unknown().optional(),
}).strict().refine((value) =>
  value.enabled !== undefined ||
  value.rolloutPercentage !== undefined ||
  value.targeting !== undefined,
);
const storedConfigurationSchema = z.object({
  enabled: z.boolean(),
  rolloutPercentage: z.number().int().min(0).max(100),
  targeting: z.unknown(),
}).strict();
const listQuerySchema = z.object({
  status: z.enum(["pending", "approved", "rejected", "cancelled", "expired"]).optional(),
  projectId: uuidSchema.optional(),
  cursor: uuidSchema.optional(),
  limit: z.coerce.number().int().min(1).max(pageMax).default(50),
}).strict();

// Keep aligned with the seven-day SQL default and trigger fallback in migration
// 20261204150000_add_approval_request_expiry_policy.
const DEFAULT_REQUEST_EXPIRY_DAYS = 7;

const approvalPolicySchema = z.object({
  requiredApprovals: z.number().int().min(1).max(5).optional(),
  requestExpiryDays: z.number().int().min(1).max(30).optional(),
  approvalDelegationEnabled: z.boolean().optional(),
}).strict().refine((value) =>
  value.requiredApprovals !== undefined ||
  value.requestExpiryDays !== undefined ||
  value.approvalDelegationEnabled !== undefined,
);

async function countEligibleApprovers(
  transaction: Prisma.TransactionClient,
  organizationId: string,
  delegationEnabled: boolean,
  excludedSubject: string,
): Promise<bigint> {
  const rows = await transaction.$queryRaw<Array<{ count: string }>>(Prisma.sql`
    SELECT COUNT(*)::text AS count
    FROM (
      SELECT direct_member."userId" AS subject
      FROM auth."member" AS direct_member
      WHERE direct_member."organizationId" = ${organizationId}
        AND direct_member."userId" <> ${excludedSubject}
        AND EXISTS (
          SELECT 1
          FROM unnest(string_to_array(direct_member."role", ',')) AS roles(role_value)
          WHERE btrim(role_value) IN ('owner', 'admin')
        )
      UNION
      SELECT delegation."delegate_subject" AS subject
      FROM "public"."approval_delegation" AS delegation
      JOIN auth."member" AS delegate_member
        ON delegate_member."organizationId" = delegation."organization_id"
       AND delegate_member."userId" = delegation."delegate_subject"
      JOIN auth."member" AS delegator_member
        ON delegator_member."organizationId" = delegation."organization_id"
       AND delegator_member."userId" = delegation."delegator_subject"
      WHERE ${delegationEnabled}::boolean = TRUE
        AND delegation."organization_id" = ${organizationId}
        AND delegation."delegate_subject" <> ${excludedSubject}
        AND delegation."delegator_subject" <> ${excludedSubject}
        AND delegation."status" = 'active'
        AND delegation."expires_at" > clock_timestamp()
        AND EXISTS (
          SELECT 1
          FROM unnest(string_to_array(delegator_member."role", ',')) AS roles(role_value)
          WHERE btrim(role_value) IN ('owner', 'admin')
        )
    ) AS eligible_subjects
  `);
  return BigInt(rows[0]?.count ?? "0");
}

type ConfigurationState = {
  enabled: boolean;
  rolloutPercentage: number;
  targeting: Prisma.InputJsonValue;
};

function parseInput<T>(schema: z.ZodType<T>, input: unknown, message: string): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException(message);
  return result.data;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return "[" + value.map((entry) => canonicalJson(entry)).join(",") + "]";
  }
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return "{" + Object.keys(record).sort().map((key) =>
      JSON.stringify(key) + ":" + canonicalJson(record[key]),
    ).join(",") + "}";
  }
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new Error("Configuration is not JSON serializable.");
  return serialized;
}

function configurationFingerprint(configuration: {
  enabled: boolean;
  rolloutPercentage: number;
  targeting: unknown;
} | null): string {
  return createHash("sha256")
    .update(canonicalJson(configuration))
    .digest("hex");
}

function targetingConfigured(targeting: unknown): boolean {
  if (targeting === null || typeof targeting !== "object" || Array.isArray(targeting)) return false;
  const value = targeting as { rules?: unknown; segments?: unknown };
  return (Array.isArray(value.rules) && value.rules.length > 0) ||
    (Array.isArray(value.segments) && value.segments.length > 0);
}

function configurationAuditState(configuration: ConfigurationState | {
  enabled: boolean;
  rolloutPercentage: number;
  targeting: unknown;
}): AuditSnapshot {
  return {
    enabled: configuration.enabled,
    rolloutPercentage: configuration.rolloutPercentage,
    targetingConfigured: targetingConfigured(configuration.targeting),
  };
}

function changedFields(
  before: { enabled: boolean; rolloutPercentage: number; targeting: unknown },
  after: { enabled: boolean; rolloutPercentage: number; targeting: unknown },
): string[] {
  const changed: string[] = [];
  if (before.enabled !== after.enabled) changed.push("enabled");
  if (before.rolloutPercentage !== after.rolloutPercentage) changed.push("rolloutPercentage");
  if (canonicalJson(before.targeting) !== canonicalJson(after.targeting)) changed.push("targeting");
  return changed;
}

async function approvalRequestExpired(
  transaction: Prisma.TransactionClient,
  approvalRequestId: string,
  organizationId: string,
): Promise<boolean> {
  const rows = await transaction.$queryRaw<Array<{ expired: boolean }>>(
    Prisma.sql`
      SELECT "expires_at" <= clock_timestamp() AS "expired"
      FROM "public"."approval_request"
      WHERE "id" = ${approvalRequestId}::uuid
        AND "organization_id" = ${organizationId}
      FOR UPDATE
    `,
  );
  return rows[0]?.expired ?? true;
}

type VoteAuthority = {
  source: "direct" | "delegated";
  delegationId: string | null;
  delegatorSubject: string | null;
};

async function currentOrganizationRoles(
  transaction: Prisma.TransactionClient,
  organizationId: string,
  subject: string,
): Promise<string[]> {
  const rows = await transaction.$queryRaw<Array<{ role: string }>>(Prisma.sql`
    SELECT "role"
    FROM auth."member"
    WHERE "organizationId" = ${organizationId}
      AND "userId" = ${subject}
    FOR SHARE
  `);
  return rows[0]?.role ? parseOrganizationRoles(rows[0].role) : [];
}

async function authorizeApprovalVote(
  transaction: Prisma.TransactionClient,
  organizationId: string,
  approvalRequestId: string,
  snapshotCreatedAt: Date | null,
  subject: string,
): Promise<VoteAuthority> {
  const actorRoles = await currentOrganizationRoles(transaction, organizationId, subject);
  const isDirectApprover = actorRoles.some((role) => role === "owner" || role === "admin");

  // Existing rows predate immutable approver snapshots. Preserve their original
  // direct owner/admin behavior, but never infer a delegate for a legacy request.
  if (snapshotCreatedAt === null) {
    if (!isDirectApprover) {
      throw new ForbiddenException("You are not eligible to decide this approval request.");
    }
    return { source: "direct", delegationId: null, delegatorSubject: null };
  }

  const snapshot = await transaction.approvalRequestApprover.findUnique({
    where: {
      approvalRequestId_approverSubject: {
        approvalRequestId,
        approverSubject: subject,
      },
    },
  });
  if (!snapshot) {
    throw new ForbiddenException("You are not eligible to decide this approval request.");
  }

  if (isDirectApprover) {
    // A delegate who also has direct owner/admin authority is still one human
    // voter and may use that direct authority if their grant has been revoked.
    return { source: "direct", delegationId: null, delegatorSubject: null };
  }
  if (snapshot.source !== "delegated" || !snapshot.delegationId || !snapshot.delegatorSubject) {
    throw new ForbiddenException("You no longer have direct approval authority for this request.");
  }

  const grantRows = await transaction.$queryRaw<Array<{
    status: string;
    unexpired: boolean;
    delegatorRole: string;
  }>>(Prisma.sql`
    SELECT
      delegation."status" AS "status",
      delegation."expires_at" > clock_timestamp() AS "unexpired",
      delegator_member."role" AS "delegatorRole"
    FROM "public"."approval_delegation" AS delegation
    JOIN auth."member" AS delegate_member
      ON delegate_member."organizationId" = delegation."organization_id"
     AND delegate_member."userId" = delegation."delegate_subject"
    JOIN auth."member" AS delegator_member
      ON delegator_member."organizationId" = delegation."organization_id"
     AND delegator_member."userId" = delegation."delegator_subject"
    WHERE delegation."id" = ${snapshot.delegationId}::uuid
      AND delegation."organization_id" = ${organizationId}
      AND delegation."delegate_subject" = ${subject}
      AND delegation."delegator_subject" = ${snapshot.delegatorSubject}
    FOR SHARE OF delegation, delegate_member, delegator_member
  `);
  const grant = grantRows[0];
  const delegatorRoles = grant ? parseOrganizationRoles(grant.delegatorRole) : [];
  if (
    !grant ||
    grant.status !== "active" ||
    !grant.unexpired ||
    !delegatorRoles.some((role) => role === "owner" || role === "admin")
  ) {
    throw new ForbiddenException("The approval delegation is no longer active.");
  }
  return {
    source: "delegated",
    delegationId: snapshot.delegationId,
    delegatorSubject: snapshot.delegatorSubject,
  };
}

function validateStoredConfiguration(value: Prisma.JsonValue): ConfigurationState {
  const parsed = storedConfigurationSchema.safeParse(value);
  if (!parsed.success) throw new Error("Stored approval configuration is invalid.");
  const targeting = parseEvaluationTargetingConfiguration(parsed.data.targeting);
  if (targeting === null) throw new Error("Stored approval targeting is invalid.");
  return {
    enabled: parsed.data.enabled,
    rolloutPercentage: parsed.data.rolloutPercentage,
    targeting: JSON.parse(JSON.stringify(targeting)) as Prisma.InputJsonValue,
  };
}

function publicApproval(request: {
  id: string;
  organizationId: string;
  projectId: string;
  flagId: string;
  environmentId: string;
  requestedBy: string;
  decidedBy: string | null;
  status: string;
  requestedState: Prisma.JsonValue;
  createdAt: Date;
  decidedAt: Date | null;
  cancelledBy?: string | null;
  cancelledAt?: Date | null;
  expiresAt: Date;
  expiredAt?: Date | null;
  requiredApprovals?: number;
  approvalCount?: number;
}) {
  return {
    id: request.id,
    organizationId: request.organizationId,
    projectId: request.projectId,
    flagId: request.flagId,
    environmentId: request.environmentId,
    operation: "flag_environment_config.update" as const,
    requestedBy: request.requestedBy,
    decidedBy: request.decidedBy,
    status: request.status,
    requestedState: request.requestedState,
    requiredApprovals: request.requiredApprovals ?? 1,
    approvalCount: request.approvalCount ?? 0,
    createdAt: request.createdAt.toISOString(),
    decidedAt: request.decidedAt?.toISOString() ?? null,
    cancelledBy: request.cancelledBy ?? null,
    cancelledAt: request.cancelledAt?.toISOString() ?? null,
    expiresAt: request.expiresAt.toISOString(),
    expiredAt: request.expiredAt?.toISOString() ?? null,
  };
}

@Injectable()
export class ApprovalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly membershipAuthorization: MembershipAuthorizationService,
    private readonly audit: AuditService,
    private readonly eventStreams: EvaluationEventStreamService,
  ) {}

  async getPolicy(
    principal: ApplicationPrincipal,
    organizationId: string,
  ) {
    const membership = await this.membershipAuthorization.requirePermission(
      principal, organizationId, "approval:read",
    );
    const policy = await this.prisma.approvalPolicy.findUnique({
      where: { organizationId: membership.organizationId },
    });
    return {
      organizationId: membership.organizationId,
      requiredApprovals: policy?.requiredApprovals ?? 1,
      requestExpiryDays: policy?.requestExpiryDays ?? DEFAULT_REQUEST_EXPIRY_DAYS,
      approvalDelegationEnabled: policy?.approvalDelegationEnabled ?? false,
      updatedBy: policy?.updatedBy ?? null,
      updatedAt: policy?.updatedAt.toISOString() ?? null,
    };
  }

  async updatePolicy(
    principal: ApplicationPrincipal,
    organizationId: string,
    input: unknown,
  ) {
    const membership = await this.membershipAuthorization.requirePermission(
      principal, organizationId, "approval:policy",
    );
    const parsed = parseInput(
      approvalPolicySchema,
      input,
      "Approval policy input is invalid.",
    );
    return retrySerializableTransaction(() => this.prisma.$transaction(async (transaction) => {
      const existing = await transaction.approvalPolicy.findUnique({
        where: { organizationId: membership.organizationId },
      });
      const previousRequiredApprovals = existing?.requiredApprovals ?? 1;
      const previousRequestExpiryDays = existing?.requestExpiryDays ?? DEFAULT_REQUEST_EXPIRY_DAYS;
      const previousDelegationEnabled = existing?.approvalDelegationEnabled ?? false;
      const nextRequiredApprovals = parsed.requiredApprovals ?? previousRequiredApprovals;
      const nextRequestExpiryDays = parsed.requestExpiryDays ?? previousRequestExpiryDays;
      const nextDelegationEnabled = parsed.approvalDelegationEnabled ?? previousDelegationEnabled;

      if (
        parsed.requiredApprovals !== undefined ||
        (parsed.approvalDelegationEnabled === true && !previousDelegationEnabled)
      ) {
        const eligibleApprovers = await countEligibleApprovers(
          transaction,
          membership.organizationId,
          nextDelegationEnabled,
          membership.subject,
        );
        if (eligibleApprovers < BigInt(nextRequiredApprovals)) {
          throw new ConflictException(
            "The organization does not have enough distinct owner/admin accounts for this approval quorum.",
          );
        }
      }

      if (
        previousRequiredApprovals === nextRequiredApprovals &&
        previousRequestExpiryDays === nextRequestExpiryDays &&
        previousDelegationEnabled === nextDelegationEnabled
      ) {
        return {
          organizationId: membership.organizationId,
          requiredApprovals: previousRequiredApprovals,
          requestExpiryDays: previousRequestExpiryDays,
          approvalDelegationEnabled: previousDelegationEnabled,
          updatedBy: existing?.updatedBy ?? null,
          updatedAt: existing?.updatedAt.toISOString() ?? null,
        };
      }

      const updated = await transaction.approvalPolicy.upsert({
        where: { organizationId: membership.organizationId },
        create: {
          organizationId: membership.organizationId,
          requiredApprovals: nextRequiredApprovals,
          requestExpiryDays: nextRequestExpiryDays,
          approvalDelegationEnabled: nextDelegationEnabled,
          updatedBy: membership.subject,
        },
        update: {
          requiredApprovals: nextRequiredApprovals,
          requestExpiryDays: nextRequestExpiryDays,
          approvalDelegationEnabled: nextDelegationEnabled,
          updatedBy: membership.subject,
        },
      });
      await this.audit.record(transaction, {
        organizationId: membership.organizationId,
        actor: userAuditActor(principal),
        action: "approval.policy.updated",
        resourceType: "approval_policy",
        resourceId: membership.organizationId,
        beforeState: {
          requiredApprovals: previousRequiredApprovals,
          requestExpiryDays: previousRequestExpiryDays,
          approvalDelegationEnabled: previousDelegationEnabled,
        },
        afterState: {
          requiredApprovals: updated.requiredApprovals,
          requestExpiryDays: updated.requestExpiryDays,
          approvalDelegationEnabled: updated.approvalDelegationEnabled,
        },
      });
      return {
        organizationId: membership.organizationId,
        requiredApprovals: updated.requiredApprovals,
        requestExpiryDays: updated.requestExpiryDays,
        approvalDelegationEnabled: updated.approvalDelegationEnabled,
        updatedBy: updated.updatedBy,
        updatedAt: updated.updatedAt.toISOString(),
      };
    }, { isolationLevel: "Serializable" }));
  }

  async requestConfigurationChange(
    principal: ApplicationPrincipal,
    organizationId: string,
    projectId: string,
    flagId: string,
    environmentId: string,
    input: unknown,
  ) {
    const membership = await this.membershipAuthorization.requirePermission(
      principal, organizationId, "flag:update",
    );
    const trustedProjectId = parseInput(uuidSchema, projectId, "Project ID is invalid.");
    const trustedFlagId = parseInput(uuidSchema, flagId, "Feature flag ID is invalid.");
    const trustedEnvironmentId = parseInput(uuidSchema, environmentId, "Environment ID is invalid.");
    const changes = parseInput(
      requestConfigurationSchema,
      input,
      "Feature flag configuration input is invalid.",
    );

    return retrySerializableTransaction(() => this.prisma.$transaction(async (transaction) => {
      const flag = await transaction.featureFlag.findFirst({
        where: {
          id: trustedFlagId,
          projectId: trustedProjectId,
          archivedAt: null,
          project: { is: { organizationId: membership.organizationId, archivedAt: null } },
        },
        select: { id: true, projectId: true },
      });
      if (!flag) throw new NotFoundException("Feature flag not found.");

      const environment = await transaction.environment.findFirst({
        where: { id: trustedEnvironmentId, projectId: flag.projectId, archivedAt: null },
        select: { id: true },
      });
      if (!environment) throw new NotFoundException("Active project environment not found.");

      const existing = await transaction.flagEnvironmentConfig.findUnique({
        where: { flagId_environmentId: { flagId: flag.id, environmentId: environment.id } },
        select: { id: true, enabled: true, rolloutPercentage: true, targeting: true },
      });
      const currentState = {
        enabled: existing?.enabled ?? false,
        rolloutPercentage: existing?.rolloutPercentage ?? 100,
        targeting: existing?.targeting ?? { rules: [], segments: [] },
      };

      let targeting = currentState.targeting as Prisma.InputJsonValue;
      if (changes.targeting !== undefined) {
        const parsedTargeting = parseEvaluationTargetingConfiguration(changes.targeting);
        if (parsedTargeting === null) throw new BadRequestException("Targeting configuration is invalid.");
        targeting = JSON.parse(JSON.stringify(parsedTargeting)) as Prisma.InputJsonValue;
      }

      const requestedState: ConfigurationState = {
        enabled: changes.enabled ?? currentState.enabled,
        rolloutPercentage: changes.rolloutPercentage ?? currentState.rolloutPercentage,
        targeting,
      };
      const pending = await transaction.approvalRequest.findFirst({
        where: {
          organizationId: membership.organizationId,
          flagId: flag.id,
          environmentId: environment.id,
          status: "pending",
        },
        select: { id: true },
      });
      if (pending) {
        throw new ConflictException("A configuration approval request is already pending for this flag and environment.");
      }

      const policy = await transaction.approvalPolicy.findUnique({
        where: { organizationId: membership.organizationId },
        select: { requiredApprovals: true, approvalDelegationEnabled: true },
      });
      const requiredApprovals = policy?.requiredApprovals ?? 1;
      const delegationEnabled = policy?.approvalDelegationEnabled ?? false;
      const eligibleApprovers = await countEligibleApprovers(
        transaction,
        membership.organizationId,
        delegationEnabled,
        membership.subject,
      );
      if (eligibleApprovers < BigInt(requiredApprovals)) {
        throw new ConflictException(
          "The organization no longer has enough distinct owner/admin accounts for this approval quorum.",
        );
      }

      const approval = await transaction.approvalRequest.create({
        data: {
          organizationId: membership.organizationId,
          requiredApprovals,
          projectId: flag.projectId,
          flagId: flag.id,
          environmentId: environment.id,
          requestedBy: membership.subject,
          baseConfigFingerprint: configurationFingerprint(existing
            ? { enabled: existing.enabled, rolloutPercentage: existing.rolloutPercentage, targeting: existing.targeting }
            : null),
          requestedState: requestedState as unknown as Prisma.InputJsonValue,
        },
      });
      if (delegationEnabled) {
        await transaction.$queryRaw(Prisma.sql`
          SELECT delegation."id"
          FROM "public"."approval_delegation" AS delegation
          JOIN auth."member" AS delegate_member
            ON delegate_member."organizationId" = delegation."organization_id"
           AND delegate_member."userId" = delegation."delegate_subject"
          JOIN auth."member" AS delegator_member
            ON delegator_member."organizationId" = delegation."organization_id"
           AND delegator_member."userId" = delegation."delegator_subject"
          WHERE delegation."organization_id" = ${membership.organizationId}
            AND delegation."status" = 'active'
            AND delegation."expires_at" > clock_timestamp()
            AND EXISTS (
              SELECT 1
              FROM unnest(string_to_array(delegator_member."role", ',')) AS roles(role_value)
              WHERE btrim(role_value) IN ('owner', 'admin')
            )
          FOR SHARE OF delegation, delegate_member, delegator_member
        `);
      }
      const directSnapshotRows = await transaction.$queryRaw<Array<{ approverSubject: string }>>(Prisma.sql`
        INSERT INTO "public"."approval_request_approver" (
          "approval_request_id", "organization_id", "approver_subject",
          "source", "delegation_id", "delegator_subject"
        )
        SELECT
          ${approval.id}::uuid,
          ${membership.organizationId},
          direct_member."userId",
          'direct',
          NULL,
          NULL
        FROM auth."member" AS direct_member
        WHERE direct_member."organizationId" = ${membership.organizationId}
          AND direct_member."userId" <> ${membership.subject}
          AND EXISTS (
            SELECT 1
            FROM unnest(string_to_array(direct_member."role", ',')) AS roles(role_value)
            WHERE btrim(role_value) IN ('owner', 'admin')
          )
          AND (
            ${delegationEnabled}::boolean = FALSE
            OR NOT EXISTS (
              SELECT 1
              FROM "public"."approval_delegation" AS delegated
              JOIN auth."member" AS delegated_grantor
                ON delegated_grantor."organizationId" = delegated."organization_id"
               AND delegated_grantor."userId" = delegated."delegator_subject"
              WHERE delegated."organization_id" = ${membership.organizationId}
                AND delegated."delegate_subject" = direct_member."userId"
                AND delegated."status" = 'active'
                AND delegated."expires_at" > clock_timestamp()
                AND EXISTS (
                  SELECT 1
                  FROM unnest(string_to_array(delegated_grantor."role", ',')) AS grantor_roles(role_value)
                  WHERE btrim(role_value) IN ('owner', 'admin')
                )
            )
          )
        RETURNING "approver_subject" AS "approverSubject"
      `);
      const delegatedSnapshotRows = delegationEnabled
        ? await transaction.$queryRaw<Array<{ approverSubject: string }>>(Prisma.sql`
            INSERT INTO "public"."approval_request_approver" (
              "approval_request_id", "organization_id", "approver_subject",
              "source", "delegation_id", "delegator_subject"
            )
            SELECT
              ${approval.id}::uuid,
              ${membership.organizationId},
              delegated."delegate_subject",
              'delegated',
              delegated."id",
              delegated."delegator_subject"
            FROM "public"."approval_delegation" AS delegated
            JOIN auth."member" AS delegate_member
              ON delegate_member."organizationId" = delegated."organization_id"
             AND delegate_member."userId" = delegated."delegate_subject"
            JOIN auth."member" AS delegator_member
              ON delegator_member."organizationId" = delegated."organization_id"
             AND delegator_member."userId" = delegated."delegator_subject"
            WHERE delegated."organization_id" = ${membership.organizationId}
              AND delegated."delegate_subject" <> ${membership.subject}
              AND delegated."delegator_subject" <> ${membership.subject}
              AND delegated."status" = 'active'
              AND delegated."expires_at" > clock_timestamp()
              AND EXISTS (
                SELECT 1
                FROM unnest(string_to_array(delegator_member."role", ',')) AS roles(role_value)
                WHERE btrim(role_value) IN ('owner', 'admin')
              )
              AND NOT EXISTS (
                SELECT 1
                FROM "public"."approval_request_approver" AS existing
                WHERE existing."approval_request_id" = ${approval.id}::uuid
                  AND existing."approver_subject" = delegated."delegate_subject"
              )
            ON CONFLICT ("approval_request_id", "approver_subject") DO NOTHING
            RETURNING "approver_subject" AS "approverSubject"
          `)
        : [];
      const snapshotCount = directSnapshotRows.length + delegatedSnapshotRows.length;
      if (snapshotCount < requiredApprovals) {
        throw new ConflictException("The organization no longer has enough distinct eligible approvers for this request.");
      }
      await transaction.$executeRaw(Prisma.sql`
        UPDATE "public"."approval_request"
        SET "approver_snapshot_created_at" = clock_timestamp()
        WHERE "id" = ${approval.id}::uuid
          AND "organization_id" = ${membership.organizationId}
      `);

      const fields = changedFields(currentState, requestedState);
      await this.audit.record(transaction, {
        organizationId: membership.organizationId,
        projectId: flag.projectId,
        environmentId: environment.id,
        actor: userAuditActor(principal),
        action: "approval.requested",
        resourceType: "approval_request",
        resourceId: approval.id,
        afterState: {
          operation: "flag_environment_config.update",
          status: "pending",
          requestedBy: membership.subject,
        },
        metadata: { changedFields: fields },
      });
      return publicApproval({ ...approval, approvalCount: 0 });
    }, { isolationLevel: "Serializable" })).catch((error: unknown) => {
      if (
        typeof error === "object" && error !== null &&
        "code" in error && error.code === "P2002"
      ) {
        throw new ConflictException("A configuration approval request is already pending for this flag and environment.");
      }
      throw error;
    });
  }

  async list(
    principal: ApplicationPrincipal,
    organizationId: string,
    input: unknown,
  ) {
    const membership = await this.membershipAuthorization.requirePermission(
      principal, organizationId, "flag:read",
    );
    const parsed = parseInput(listQuerySchema, input, "Approval request query is invalid.");
    const canReviewOrganizationInbox = membership.roles.some(
      (role) => role === "owner" || role === "admin",
    );
    const where = {
      organizationId: membership.organizationId,
      ...(!canReviewOrganizationInbox ? {
        approvers: { some: { approverSubject: membership.subject } },
      } : {}),
      ...(parsed.status === undefined ? {} : { status: parsed.status }),
      ...(parsed.projectId === undefined ? {} : { projectId: parsed.projectId }),
    };
    if (parsed.cursor !== undefined) {
      const cursor = await this.prisma.approvalRequest.findFirst({
        where: { ...where, id: parsed.cursor },
        select: { id: true },
      });
      if (!cursor) throw new BadRequestException("Approval request cursor is invalid for this query.");
    }
    const rows = await this.prisma.approvalRequest.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: parsed.limit + 1,
      include: {
        decisions: {
          where: { decision: "approved" },
          select: { id: true },
        },
      },
      ...(parsed.cursor === undefined ? {} : { cursor: { id: parsed.cursor }, skip: 1 }),
    });
    const hasMore = rows.length > parsed.limit;
    const pageRows = hasMore ? rows.slice(0, parsed.limit) : rows;
    return {
      requests: pageRows.map((row) => publicApproval({
        ...row,
        approvalCount: row.decisions.length,
      })),
      page: {
        limit: parsed.limit,
        hasMore,
        nextCursor: hasMore ? pageRows[pageRows.length - 1]?.id ?? null : null,
      },
    };
  }

  async approve(
    principal: ApplicationPrincipal,
    organizationId: string,
    approvalRequestId: string,
  ) {
    const membership = await this.membershipAuthorization.requirePermission(
      principal, organizationId, "flag:read",
    );
    const id = parseInput(uuidSchema, approvalRequestId, "Approval request ID is invalid.");
    const result = await retrySerializableTransaction(() => this.prisma.$transaction(async (transaction) => {
      const request = await transaction.approvalRequest.findFirst({
        where: { id, organizationId: membership.organizationId },
      });
      if (!request) throw new NotFoundException("Approval request not found.");
      if (request.requestedBy === membership.subject) {
        throw new ConflictException("The requester cannot approve their own change.");
      }
      if (request.status !== "pending") throw new ConflictException("Approval request is no longer pending.");
      if (await approvalRequestExpired(transaction, request.id, membership.organizationId)) {
        throw new ConflictException("Approval request has expired.");
      }
      const authority = await authorizeApprovalVote(
        transaction,
        membership.organizationId,
        request.id,
        request.approverSnapshotCreatedAt,
        membership.subject,
      );
      const priorVote = await transaction.approvalDecision.findUnique({
        where: {
          approvalRequestId_actorId: {
            approvalRequestId: request.id,
            actorId: membership.subject,
          },
        },
        select: { id: true },
      });
      if (priorVote) throw new ConflictException("You have already voted on this approval request.");

      const flag = await transaction.featureFlag.findFirst({
        where: {
          id: request.flagId,
          projectId: request.projectId,
          archivedAt: null,
          project: { is: { organizationId: membership.organizationId, archivedAt: null } },
        },
        select: { id: true, projectId: true },
      });
      const environment = await transaction.environment.findFirst({
        where: { id: request.environmentId, projectId: request.projectId, archivedAt: null },
        select: { id: true },
      });
      if (!flag || !environment) throw new ConflictException("The requested flag or environment is no longer active.");

      const uniqueWhere = {
        flagId_environmentId: { flagId: request.flagId, environmentId: request.environmentId },
      };
      const existing = await transaction.flagEnvironmentConfig.findUnique({
        where: uniqueWhere,
        select: { id: true, enabled: true, rolloutPercentage: true, targeting: true },
      });
      const currentState = existing
        ? { enabled: existing.enabled, rolloutPercentage: existing.rolloutPercentage, targeting: existing.targeting }
        : null;
      if (configurationFingerprint(currentState) !== request.baseConfigFingerprint) {
        throw new ConflictException("The flag configuration changed after this request; submit a new approval request.");
      }

      await transaction.approvalDecision.create({
        data: {
          approvalRequestId: request.id,
          actorId: membership.subject,
          decision: "approved",
          ...(authority.source === "delegated" ? {
            delegationId: authority.delegationId!,
            delegatorSubject: authority.delegatorSubject!,
          } : {}),
        },
      });
      const approvalsReceived = await transaction.approvalDecision.count({
        where: { approvalRequestId: request.id, decision: "approved" },
      });
      await this.audit.record(transaction, {
        organizationId: membership.organizationId,
        projectId: request.projectId,
        environmentId: request.environmentId,
        actor: userAuditActor(principal),
        action: "approval.vote_recorded",
        resourceType: "approval_request",
        resourceId: request.id,
        afterState: {
          status: "pending",
          decision: "approved",
          approvalsReceived,
          approvalsRequired: request.requiredApprovals,
        },
        ...(authority.source === "delegated" ? {
          metadata: {
            decisionSource: "delegated",
            delegationId: authority.delegationId!,
            delegatorSubject: authority.delegatorSubject!,
          },
        } : {}),
      });

      if (approvalsReceived < request.requiredApprovals) {
        const pending = await transaction.approvalRequest.findFirstOrThrow({
          where: { id: request.id, organizationId: membership.organizationId },
        });
        return {
          complete: false,
          approvalRequest: publicApproval({
            ...pending,
            approvalCount: approvalsReceived,
          }),
          configuration: null,
          changed: false,
          environmentId: null,
        };
      }

      const claimed = await transaction.approvalRequest.updateMany({
        where: { id: request.id, organizationId: membership.organizationId, status: "pending" },
        data: { status: "approved", decidedBy: membership.subject, decidedAt: new Date() },
      });
      if (claimed.count !== 1) throw new ConflictException("Approval request has already been decided.");

      const requestedState = validateStoredConfiguration(request.requestedState);
      const changed = changedFields(
        currentState ?? { enabled: false, rolloutPercentage: 100, targeting: { rules: [], segments: [] } },
        requestedState,
      );
      const configuration = await transaction.flagEnvironmentConfig.upsert({
        where: uniqueWhere,
        create: {
          projectId: request.projectId,
          flagId: request.flagId,
          environmentId: request.environmentId,
          enabled: requestedState.enabled,
          rolloutPercentage: requestedState.rolloutPercentage,
          targeting: requestedState.targeting,
        },
        update: {
          enabled: requestedState.enabled,
          rolloutPercentage: requestedState.rolloutPercentage,
          targeting: requestedState.targeting,
        },
        include: { environment: { select: { id: true, key: true, name: true } } },
      });

      if (changed.length > 0) {
        await this.audit.record(transaction, {
          organizationId: membership.organizationId,
          projectId: request.projectId,
          environmentId: request.environmentId,
          actor: userAuditActor(principal),
          action: existing ? "flag_environment_config.updated" : "flag_environment_config.created",
          resourceType: "flag_environment_config",
          resourceId: configuration.id,
          ...(existing ? { beforeState: configurationAuditState(existing) } : {}),
          afterState: configurationAuditState(configuration),
          metadata: { changedFields: changed, approvalRequestId: request.id },
        });
      }
      await this.audit.record(transaction, {
        organizationId: membership.organizationId,
        projectId: request.projectId,
        environmentId: request.environmentId,
        actor: userAuditActor(principal),
        action: "approval.approved",
        resourceType: "approval_request",
        resourceId: request.id,
        afterState: {
          operation: "flag_environment_config.update",
          status: "approved",
          requestedBy: request.requestedBy,
          decidedBy: membership.subject,
          approvalsReceived,
          approvalsRequired: request.requiredApprovals,
        },
        ...(authority.source === "delegated" ? {
          metadata: {
            decisionSource: "delegated",
            delegationId: authority.delegationId!,
            delegatorSubject: authority.delegatorSubject!,
          },
        } : {}),
      });
      const updated = await transaction.approvalRequest.findFirstOrThrow({
        where: { id: request.id, organizationId: membership.organizationId },
      });
      return {
        complete: true,
        approvalRequest: publicApproval({
          ...updated,
          approvalCount: approvalsReceived,
        }),
        configuration,
        changed: changed.length > 0,
        environmentId: request.environmentId,
      };
    }, { isolationLevel: "Serializable" })).catch((error: unknown) => {
      if (
        typeof error === "object" && error !== null &&
        "code" in error && error.code === "P2002"
      ) {
        throw new ConflictException("You have already voted on this approval request.");
      }
      throw error;
    });

    if (result.complete && result.changed && result.environmentId) {
      try {
        this.eventStreams.publishRefresh(result.environmentId);
      } catch {
        // Configuration is committed; refresh delivery remains best-effort.
      }
    }
    return {
      approvalRequest: result.approvalRequest,
      progress: {
        approvalsReceived: result.approvalRequest.approvalCount,
        approvalsRequired: result.approvalRequest.requiredApprovals,
        complete: result.complete,
      },
      configuration: result.configuration,
    };
  }

  async reject(
    principal: ApplicationPrincipal,
    organizationId: string,
    approvalRequestId: string,
  ) {
    const membership = await this.membershipAuthorization.requirePermission(
      principal, organizationId, "flag:read",
    );
    const id = parseInput(uuidSchema, approvalRequestId, "Approval request ID is invalid.");
    return retrySerializableTransaction(() => this.prisma.$transaction(async (transaction) => {
      const request = await transaction.approvalRequest.findFirst({
        where: { id, organizationId: membership.organizationId },
      });
      if (!request) throw new NotFoundException("Approval request not found.");
      if (request.requestedBy === membership.subject) {
        throw new ConflictException("The requester cannot reject their own change.");
      }
      if (request.status !== "pending") throw new ConflictException("Approval request is no longer pending.");
      if (await approvalRequestExpired(transaction, request.id, membership.organizationId)) {
        throw new ConflictException("Approval request has expired.");
      }
      const authority = await authorizeApprovalVote(
        transaction,
        membership.organizationId,
        request.id,
        request.approverSnapshotCreatedAt,
        membership.subject,
      );
      const priorVote = await transaction.approvalDecision.findUnique({
        where: {
          approvalRequestId_actorId: {
            approvalRequestId: request.id,
            actorId: membership.subject,
          },
        },
        select: { id: true },
      });
      if (priorVote) throw new ConflictException("You have already voted on this approval request.");

      await transaction.approvalDecision.create({
        data: {
          approvalRequestId: request.id,
          actorId: membership.subject,
          decision: "rejected",
          ...(authority.source === "delegated" ? {
            delegationId: authority.delegationId!,
            delegatorSubject: authority.delegatorSubject!,
          } : {}),
        },
      });
      const updatedCount = await transaction.approvalRequest.updateMany({
        where: { id: request.id, organizationId: membership.organizationId, status: "pending" },
        data: { status: "rejected", decidedBy: membership.subject, decidedAt: new Date() },
      });
      if (updatedCount.count !== 1) throw new ConflictException("Approval request has already been decided.");
      const approvalsReceived = await transaction.approvalDecision.count({
        where: { approvalRequestId: request.id, decision: "approved" },
      });
      await this.audit.record(transaction, {
        organizationId: membership.organizationId,
        projectId: request.projectId,
        environmentId: request.environmentId,
        actor: userAuditActor(principal),
        action: "approval.rejected",
        resourceType: "approval_request",
        resourceId: request.id,
        afterState: {
          operation: "flag_environment_config.update",
          status: "rejected",
          requestedBy: request.requestedBy,
          decidedBy: membership.subject,
          approvalsReceived,
          approvalsRequired: request.requiredApprovals,
        },
        ...(authority.source === "delegated" ? {
          metadata: {
            decisionSource: "delegated",
            delegationId: authority.delegationId!,
            delegatorSubject: authority.delegatorSubject!,
          },
        } : {}),
      });
      const updated = await transaction.approvalRequest.findFirstOrThrow({
        where: { id: request.id, organizationId: membership.organizationId },
      });
      return publicApproval({
        ...updated,
        approvalCount: approvalsReceived,
      });
    }, { isolationLevel: "Serializable" })).catch((error: unknown) => {
      if (
        typeof error === "object" && error !== null &&
        "code" in error && error.code === "P2002"
      ) {
        throw new ConflictException("You have already voted on this approval request.");
      }
      throw error;
    });
  }

  async cancel(
    principal: ApplicationPrincipal,
    organizationId: string,
    approvalRequestId: string,
  ) {
    const membership = await this.membershipAuthorization.requirePermission(
      principal, organizationId, "flag:update",
    );
    const id = parseInput(uuidSchema, approvalRequestId, "Approval request ID is invalid.");
    // The shared helper retries Prisma P2034 serialization conflicts with bounded exponential backoff.
    // See ../prisma/serializable-transaction.ts for retry and exhaustion semantics.
    return retrySerializableTransaction(() => this.prisma.$transaction(async (transaction) => {
      const request = await transaction.approvalRequest.findFirst({
        where: { id, organizationId: membership.organizationId },
      });
      if (!request) throw new NotFoundException("Approval request not found.");
      if (request.requestedBy !== membership.subject) {
        throw new ForbiddenException("Only the requester can cancel this approval request.");
      }
      if (request.status !== "pending") {
        throw new ConflictException("Only a pending approval request can be cancelled.");
      }
      // Enforce the deadline in the same SQL statement as the terminal transition.
      // This avoids JavaScript millisecond precision and a check/update race.
      const cancelledRows = await transaction.$queryRaw<Array<{ cancelledAt: Date }>>(
        Prisma.sql`
          UPDATE "public"."approval_request"
          SET
            "status" = 'cancelled',
            "cancelled_by" = ${membership.subject},
            "cancelled_at" = clock_timestamp()
          WHERE "id" = ${request.id}::uuid
            AND "organization_id" = ${membership.organizationId}
            AND "requested_by" = ${membership.subject}
            AND "status" = 'pending'
            AND "expires_at" > clock_timestamp()
          RETURNING "cancelled_at" AS "cancelledAt"
        `,
      );
      const cancelledRow = cancelledRows[0];
      if (!cancelledRow) {
        throw new ConflictException("Approval request is no longer pending or has expired.");
      }
      const cancelledAt = cancelledRow.cancelledAt;

      const approvalsReceived = await transaction.approvalDecision.count({
        where: { approvalRequestId: request.id, decision: "approved" },
      });
      await this.audit.record(transaction, {
        organizationId: membership.organizationId,
        projectId: request.projectId,
        environmentId: request.environmentId,
        actor: userAuditActor(principal),
        action: "approval.cancelled",
        resourceType: "approval_request",
        resourceId: request.id,
        beforeState: {
          status: "pending",
          requestedBy: request.requestedBy,
          projectId: request.projectId,
          requiredApprovals: request.requiredApprovals,
          approvalsReceived,
        },
        afterState: {
          originalOperation: "flag_environment_config.update",
          status: "cancelled",
          requestedBy: request.requestedBy,
          cancelledBy: membership.subject,
          cancelledAt: cancelledAt.toISOString(),
          approvalsReceived,
          approvalsRequired: request.requiredApprovals,
        },
      });

      const updated = await transaction.approvalRequest.findFirstOrThrow({
        where: { id: request.id, organizationId: membership.organizationId },
      });
      return publicApproval({
        ...updated,
        approvalCount: approvalsReceived,
      });
    }, { isolationLevel: "Serializable" }));
  }

}
