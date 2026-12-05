import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";
import { z } from "zod";

import { Prisma } from "../generated/prisma/client.js";
import { AuditService, userAuditActor } from "../audit/audit.service.js";
import { parseOrganizationRoles } from "../organizations/membership-authorization.service.js";
import { MembershipAuthorizationService } from "../organizations/membership-authorization.service.js";
import { retrySerializableTransaction } from "../prisma/serializable-transaction.js";
import { PrismaService } from "../prisma/prisma.service.js";

const uuidSchema = z.string().uuid();
const createSchema = z.object({
  delegateSubject: z.string().trim().min(1).max(255),
  durationDays: z.number().int().min(1).max(30).default(30),
}).strict();

const EXPIRY_SERVICE_ACTOR = {
  type: "service" as const,
  id: "approval-delegation-expiry",
};

type DelegationRow = {
  id: string;
  organizationId: string;
  delegatorSubject: string;
  delegateSubject: string;
  status: string;
  durationDays: number;
  createdAt: Date;
  acceptedAt: Date | null;
  declinedAt: Date | null;
  revokedAt: Date | null;
  revokedBy: string | null;
  expiredAt: Date | null;
  expiresAt: Date;
};

function parseInput<T>(schema: z.ZodType<T>, input: unknown, message: string): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException(message);
  return result.data;
}

function publicDelegation(row: DelegationRow) {
  const elapsed = row.expiresAt.getTime() <= Date.now();
  const status = elapsed && ["pending", "active"].includes(row.status)
    ? "expired"
    : row.status;
  return {
    id: row.id,
    organizationId: row.organizationId,
    delegatorSubject: row.delegatorSubject,
    delegateSubject: row.delegateSubject,
    status,
    durationDays: row.durationDays,
    createdAt: row.createdAt.toISOString(),
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    declinedAt: row.declinedAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    revokedBy: row.revokedBy,
    expiredAt: row.expiredAt?.toISOString() ?? (status === "expired" ? row.expiresAt.toISOString() : null),
    expiresAt: row.expiresAt.toISOString(),
  };
}

@Injectable()
export class ApprovalDelegationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly membershipAuthorization: MembershipAuthorizationService,
    private readonly audit: AuditService,
  ) {}

  private async lockSubjects(
    transaction: Prisma.TransactionClient,
    organizationId: string,
    subjects: readonly string[],
  ): Promise<void> {
    const keys = [...new Set(subjects)].sort();
    for (const subject of keys) {
      // Advisory locks serialize the one-outgoing / one-incoming invariant
      // even when there is no existing row to lock.
      await transaction.$queryRaw(
        Prisma.sql`
          SELECT 1 AS "locked"
          FROM (
            SELECT pg_advisory_xact_lock(
              hashtextextended(${organizationId + ":" + subject}, 0)
            )
          ) AS lock_acquired
        `,
      );
    }
  }

  private async expireRelated(
    transaction: Prisma.TransactionClient,
    organizationId: string,
    subjects: readonly string[],
  ): Promise<void> {
    const expired = await transaction.$queryRaw<Array<{
      id: string;
      delegatorSubject: string;
      delegateSubject: string;
      expiresAt: Date;
      expiredAt: Date;
      previousStatus: string;
    }>>(Prisma.sql`
      UPDATE "public"."approval_delegation"
      SET
        "status" = 'expired',
        "expired_at" = GREATEST(clock_timestamp(), "expires_at")
      WHERE "organization_id" = ${organizationId}
        AND "status" IN ('pending', 'active')
        AND "expires_at" <= clock_timestamp()
        AND (
          "delegator_subject" IN (${Prisma.join([...subjects])})
          OR "delegate_subject" IN (${Prisma.join([...subjects])})
        )
      RETURNING
        "id",
        "delegator_subject" AS "delegatorSubject",
        "delegate_subject" AS "delegateSubject",
        "expires_at" AS "expiresAt",
        "expired_at" AS "expiredAt",
        CASE WHEN "accepted_at" IS NULL THEN 'pending' ELSE 'active' END AS "previousStatus"
    `);
    for (const row of expired) {
      await this.audit.record(transaction, {
        organizationId,
        actor: EXPIRY_SERVICE_ACTOR,
        action: "approval.delegation.expired",
        resourceType: "approval_delegation",
        resourceId: row.id,
        beforeState: {
          status: row.previousStatus,
          delegatorSubject: row.delegatorSubject,
          delegateSubject: row.delegateSubject,
          expiresAt: row.expiresAt.toISOString(),
        },
        afterState: {
          status: "expired",
          expiredAt: row.expiredAt.toISOString(),
        },
      });
    }
  }

  private async currentRoles(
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

  async list(principal: ApplicationPrincipal, organizationId: string) {
    const membership = await this.membershipAuthorization.requirePermission(
      principal,
      organizationId,
      "flag:read",
    );
    const rows = await this.prisma.approvalDelegation.findMany({
      where: membership.roles.includes("owner")
        ? { organizationId: membership.organizationId }
        : {
            organizationId: membership.organizationId,
            OR: [
              { delegatorSubject: membership.subject },
              { delegateSubject: membership.subject },
            ],
          },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    return { delegations: rows.map(publicDelegation) };
  }

  async create(
    principal: ApplicationPrincipal,
    organizationId: string,
    input: unknown,
  ) {
    const membership = await this.membershipAuthorization.requirePermission(
      principal,
      organizationId,
      "approval:delegate",
    );
    if (!membership.roles.some((role) => role === "owner" || role === "admin")) {
      throw new ForbiddenException("Only organization owners and admins may delegate approval authority.");
    }
    const parsed = parseInput(createSchema, input, "Approval delegation input is invalid.");
    if (parsed.delegateSubject === membership.subject) {
      throw new BadRequestException("An approval cannot be delegated to the same account.");
    }

    return retrySerializableTransaction(() => this.prisma.$transaction(async (transaction) => {
      await this.lockSubjects(
        transaction,
        membership.organizationId,
        [membership.subject, parsed.delegateSubject],
      );
      await this.expireRelated(
        transaction,
        membership.organizationId,
        [membership.subject, parsed.delegateSubject],
      );
      const grantorRoles = await this.currentRoles(
        transaction,
        membership.organizationId,
        membership.subject,
      );
      if (!grantorRoles.some((role) => role === "owner" || role === "admin")) {
        throw new ForbiddenException("Only active organization owners and admins may delegate approval authority.");
      }

      const policy = await transaction.approvalPolicy.findUnique({
        where: { organizationId: membership.organizationId },
        select: { approvalDelegationEnabled: true },
      });
      if (!policy?.approvalDelegationEnabled) {
        throw new ConflictException("Approval delegation is not enabled for this organization.");
      }

      const targetRows = await transaction.$queryRaw<Array<{ role: string }>>(Prisma.sql`
        SELECT "role"
        FROM auth."member"
        WHERE "organizationId" = ${membership.organizationId}
          AND "userId" = ${parsed.delegateSubject}
        FOR SHARE
      `);
      if (!targetRows[0]) {
        throw new NotFoundException("The delegate must be an active member of this organization.");
      }

      const existing = await transaction.approvalDelegation.findFirst({
        where: {
          organizationId: membership.organizationId,
          status: { in: ["pending", "active"] },
          OR: [
            { delegatorSubject: membership.subject },
            { delegateSubject: parsed.delegateSubject },
          ],
        },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException("An active or pending delegation already occupies this account's incoming or outgoing slot.");
      }

      const grant = await transaction.approvalDelegation.create({
        data: {
          organizationId: membership.organizationId,
          delegatorSubject: membership.subject,
          delegateSubject: parsed.delegateSubject,
          durationDays: parsed.durationDays,
          status: "pending",
        },
      });
      await this.audit.record(transaction, {
        organizationId: membership.organizationId,
        actor: userAuditActor(principal),
        action: "approval.delegation.created",
        resourceType: "approval_delegation",
        resourceId: grant.id,
        afterState: {
          status: grant.status,
          delegatorSubject: grant.delegatorSubject,
          delegateSubject: grant.delegateSubject,
          durationDays: grant.durationDays,
          expiresAt: grant.expiresAt.toISOString(),
        },
      });
      return publicDelegation(grant);
    }, { isolationLevel: "Serializable" })).catch((error: unknown) => {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
        throw new ConflictException("An active or pending delegation already occupies this account's incoming or outgoing slot.");
      }
      throw error;
    });
  }

  async accept(
    principal: ApplicationPrincipal,
    organizationId: string,
    delegationId: string,
  ) {
    const membership = await this.membershipAuthorization.requirePermission(
      principal,
      organizationId,
      "flag:read",
    );
    const id = parseInput(uuidSchema, delegationId, "Approval delegation ID is invalid.");
    return retrySerializableTransaction(() => this.prisma.$transaction(async (transaction) => {
      const initial = await transaction.approvalDelegation.findFirst({
        where: { id, organizationId: membership.organizationId },
      });
      if (!initial) throw new NotFoundException("Approval delegation not found.");
      await this.lockSubjects(
        transaction,
        membership.organizationId,
        [initial.delegatorSubject, initial.delegateSubject],
      );
      await this.expireRelated(
        transaction,
        membership.organizationId,
        [initial.delegatorSubject, initial.delegateSubject],
      );
      const grant = await transaction.approvalDelegation.findFirst({
        where: { id, organizationId: membership.organizationId },
      });
      if (!grant) throw new NotFoundException("Approval delegation not found.");
      const delegateRoles = await this.currentRoles(
        transaction,
        membership.organizationId,
        membership.subject,
      );
      if (delegateRoles.length === 0) {
        throw new ForbiddenException("An active organization membership is required to accept a delegation.");
      }
      if (grant.delegateSubject !== membership.subject) {
        throw new ForbiddenException("Only the intended delegate can accept this approval delegation.");
      }
      if (grant.status !== "pending") {
        throw new ConflictException("Only a pending, unexpired approval delegation can be accepted.");
      }
      const delegatorRoles = await this.currentRoles(
        transaction,
        membership.organizationId,
        grant.delegatorSubject,
      );
      if (!delegatorRoles.some((role) => role === "owner" || role === "admin")) {
        throw new ConflictException("The delegator no longer has authority to grant approval delegation.");
      }

      const updatedRows = await transaction.$queryRaw<Array<{ acceptedAt: Date }>>(Prisma.sql`
        UPDATE "public"."approval_delegation"
        SET "status" = 'active', "accepted_at" = clock_timestamp()
        WHERE "id" = ${grant.id}::uuid
          AND "organization_id" = ${membership.organizationId}
          AND "status" = 'pending'
          AND "expires_at" > clock_timestamp()
        RETURNING "accepted_at" AS "acceptedAt"
      `);
      if (!updatedRows[0]) {
        throw new ConflictException("Only a pending, unexpired approval delegation can be accepted.");
      }
      const updated = await transaction.approvalDelegation.findUniqueOrThrow({
        where: { id: grant.id },
      });
      await this.audit.record(transaction, {
        organizationId: membership.organizationId,
        actor: userAuditActor(principal),
        action: "approval.delegation.accepted",
        resourceType: "approval_delegation",
        resourceId: grant.id,
        beforeState: {
          status: "pending",
          delegatorSubject: grant.delegatorSubject,
          delegateSubject: grant.delegateSubject,
        },
        afterState: {
          status: "active",
          acceptedAt: updated.acceptedAt!.toISOString(),
          expiresAt: updated.expiresAt.toISOString(),
        },
      });
      return publicDelegation(updated);
    }, { isolationLevel: "Serializable" }));
  }

  async decline(
    principal: ApplicationPrincipal,
    organizationId: string,
    delegationId: string,
  ) {
    const membership = await this.membershipAuthorization.requirePermission(
      principal,
      organizationId,
      "flag:read",
    );
    const id = parseInput(uuidSchema, delegationId, "Approval delegation ID is invalid.");
    return retrySerializableTransaction(() => this.prisma.$transaction(async (transaction) => {
      const initial = await transaction.approvalDelegation.findFirst({
        where: { id, organizationId: membership.organizationId },
      });
      if (!initial) throw new NotFoundException("Approval delegation not found.");
      await this.lockSubjects(
        transaction,
        membership.organizationId,
        [initial.delegatorSubject, initial.delegateSubject],
      );
      await this.expireRelated(
        transaction,
        membership.organizationId,
        [initial.delegatorSubject, initial.delegateSubject],
      );
      const grant = await transaction.approvalDelegation.findFirst({
        where: { id, organizationId: membership.organizationId },
      });
      if (!grant) throw new NotFoundException("Approval delegation not found.");
      const delegateRoles = await this.currentRoles(
        transaction,
        membership.organizationId,
        membership.subject,
      );
      if (delegateRoles.length === 0) {
        throw new ForbiddenException("An active organization membership is required to decline a delegation.");
      }
      if (grant.delegateSubject !== membership.subject) {
        throw new ForbiddenException("Only the intended delegate can decline this approval delegation.");
      }
      if (grant.status !== "pending") {
        throw new ConflictException("Only a pending, unexpired approval delegation can be declined.");
      }
      const updatedRows = await transaction.$queryRaw<Array<{ declinedAt: Date }>>(Prisma.sql`
        UPDATE "public"."approval_delegation"
        SET "status" = 'declined', "declined_at" = clock_timestamp()
        WHERE "id" = ${grant.id}::uuid
          AND "organization_id" = ${membership.organizationId}
          AND "status" = 'pending'
          AND "expires_at" > clock_timestamp()
        RETURNING "declined_at" AS "declinedAt"
      `);
      if (!updatedRows[0]) {
        throw new ConflictException("Only a pending, unexpired approval delegation can be declined.");
      }
      const updated = await transaction.approvalDelegation.findUniqueOrThrow({
        where: { id: grant.id },
      });
      await this.audit.record(transaction, {
        organizationId: membership.organizationId,
        actor: userAuditActor(principal),
        action: "approval.delegation.declined",
        resourceType: "approval_delegation",
        resourceId: grant.id,
        beforeState: {
          status: "pending",
          delegatorSubject: grant.delegatorSubject,
          delegateSubject: grant.delegateSubject,
        },
        afterState: {
          status: "declined",
          declinedAt: updated.declinedAt!.toISOString(),
        },
      });
      return publicDelegation(updated);
    }, { isolationLevel: "Serializable" }));
  }

  async revoke(
    principal: ApplicationPrincipal,
    organizationId: string,
    delegationId: string,
  ) {
    const membership = await this.membershipAuthorization.requirePermission(
      principal,
      organizationId,
      "flag:read",
    );
    const id = parseInput(uuidSchema, delegationId, "Approval delegation ID is invalid.");
    return retrySerializableTransaction(() => this.prisma.$transaction(async (transaction) => {
      const initial = await transaction.approvalDelegation.findFirst({
        where: { id, organizationId: membership.organizationId },
      });
      if (!initial) throw new NotFoundException("Approval delegation not found.");
      await this.lockSubjects(
        transaction,
        membership.organizationId,
        [initial.delegatorSubject, initial.delegateSubject],
      );
      await this.expireRelated(
        transaction,
        membership.organizationId,
        [initial.delegatorSubject, initial.delegateSubject],
      );
      const grant = await transaction.approvalDelegation.findFirst({
        where: { id, organizationId: membership.organizationId },
      });
      if (!grant) throw new NotFoundException("Approval delegation not found.");
      const actorRoles = await this.currentRoles(
        transaction,
        membership.organizationId,
        membership.subject,
      );
      if (actorRoles.length === 0) {
        throw new ForbiddenException("An active organization membership is required to revoke a delegation.");
      }
      if (
        grant.delegatorSubject !== membership.subject &&
        !actorRoles.includes("owner")
      ) {
        throw new ForbiddenException("Only the delegator or an organization owner can revoke this approval delegation.");
      }
      if (!["pending", "active"].includes(grant.status)) {
        throw new ConflictException("Only a pending or active approval delegation can be revoked.");
      }
      const updatedRows = await transaction.$queryRaw<Array<{ revokedAt: Date }>>(Prisma.sql`
        UPDATE "public"."approval_delegation"
        SET
          "status" = 'revoked',
          "revoked_at" = clock_timestamp(),
          "revoked_by" = ${membership.subject}
        WHERE "id" = ${grant.id}::uuid
          AND "organization_id" = ${membership.organizationId}
          AND "status" IN ('pending', 'active')
          AND "expires_at" > clock_timestamp()
        RETURNING "revoked_at" AS "revokedAt"
      `);
      if (!updatedRows[0]) {
        throw new ConflictException("Only a pending or active approval delegation can be revoked.");
      }
      const updated = await transaction.approvalDelegation.findUniqueOrThrow({
        where: { id: grant.id },
      });
      await this.audit.record(transaction, {
        organizationId: membership.organizationId,
        actor: userAuditActor(principal),
        action: "approval.delegation.revoked",
        resourceType: "approval_delegation",
        resourceId: grant.id,
        beforeState: {
          status: grant.status,
          delegatorSubject: grant.delegatorSubject,
          delegateSubject: grant.delegateSubject,
        },
        afterState: {
          status: "revoked",
          revokedAt: updated.revokedAt!.toISOString(),
          revokedBy: membership.subject,
        },
      });
      return publicDelegation(updated);
    }, { isolationLevel: "Serializable" }));
  }
}
