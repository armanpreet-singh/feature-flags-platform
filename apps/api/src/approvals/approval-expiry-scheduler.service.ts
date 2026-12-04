import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { Prisma } from "../generated/prisma/client.js";

import { AuditService } from "../audit/audit.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { retrySerializableTransaction } from "../prisma/serializable-transaction.js";

export const APPROVAL_EXPIRY_SWEEP_INTERVAL_MS = 60_000;
export const APPROVAL_EXPIRY_SWEEP_BATCH_SIZE = 100;

const APPROVAL_EXPIRY_SERVICE_ACTOR = {
  type: "service" as const,
  id: "approval-expiry-sweeper",
};

type DueApprovalRequest = {
  id: string;
  organizationId: string;
  projectId: string;
  environmentId: string;
  requestedBy: string;
  requiredApprovals: number;
  expiresAt: Date;
};

@Injectable()
export class ApprovalExpiryScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ApprovalExpiryScheduler.name);
  private interval: ReturnType<typeof setInterval> | undefined;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    // Run once on startup, then periodically. Multiple API instances are safe:
    // the database row locks and conditional state update elect one processor.
    void this.runSafely();
    this.interval = setInterval(() => {
      void this.runSafely();
    }, APPROVAL_EXPIRY_SWEEP_INTERVAL_MS);
    this.interval.unref?.();
  }

  onModuleDestroy(): void {
    if (this.interval) clearInterval(this.interval);
    this.interval = undefined;
  }

  /**
   * Expire at most one bounded batch. The database transaction locks due
   * pending rows with SKIP LOCKED and commits each status transition together
   * with its audit event. Repeated or concurrent sweeps are idempotent.
   */
  async expireDueRequests(): Promise<number> {
    return retrySerializableTransaction(() =>
      this.prisma.$transaction(async (transaction) => {
        const dueRequests = await transaction.$queryRaw<DueApprovalRequest[]>(
          Prisma.sql`
            SELECT
              request."id"::text AS "id",
              request."organization_id" AS "organizationId",
              request."project_id"::text AS "projectId",
              request."environment_id"::text AS "environmentId",
              request."requested_by" AS "requestedBy",
              request."required_approvals"::integer AS "requiredApprovals",
              request."expires_at" AS "expiresAt"
            FROM "public"."approval_request" AS request
            WHERE request."status" = 'pending'
              AND request."expires_at" <= clock_timestamp()
            ORDER BY request."expires_at" ASC, request."id" ASC
            LIMIT ${APPROVAL_EXPIRY_SWEEP_BATCH_SIZE}
            FOR UPDATE SKIP LOCKED
          `,
        );
        if (dueRequests.length === 0) return 0;

        let expiredCount = 0;

        for (const request of dueRequests) {
          // Use PostgreSQL's full TIMESTAMPTZ precision for both the cutoff and
          // stored terminal timestamp; do not round through JavaScript Date.
          const updated = await transaction.$queryRaw<Array<{ expiredAt: Date }>>(
            Prisma.sql`
              UPDATE "public"."approval_request"
              SET
                "status" = 'expired',
                "expired_at" = GREATEST(clock_timestamp(), "expires_at")
              WHERE "id" = ${request.id}::uuid
                AND "organization_id" = ${request.organizationId}
                AND "status" = 'pending'
                AND "expires_at" <= clock_timestamp()
              RETURNING "expired_at" AS "expiredAt"
            `,
          );
          const updatedRequest = updated[0];
          if (!updatedRequest) continue;
          const expiredAt = updatedRequest.expiredAt;

          const approvalsReceived = await transaction.approvalDecision.count({
            where: {
              approvalRequestId: request.id,
              decision: "approved",
            },
          });
          await this.audit.record(transaction, {
            organizationId: request.organizationId,
            projectId: request.projectId,
            environmentId: request.environmentId,
            actor: APPROVAL_EXPIRY_SERVICE_ACTOR,
            action: "approval.expired",
            resourceType: "approval_request",
            resourceId: request.id,
            beforeState: {
              status: "pending",
              requestedBy: request.requestedBy,
              expiresAt: request.expiresAt.toISOString(),
              approvalsReceived,
              approvalsRequired: request.requiredApprovals,
            },
            afterState: {
              status: "expired",
              requestedBy: request.requestedBy,
              expiredAt: expiredAt.toISOString(),
              approvalsReceived,
              approvalsRequired: request.requiredApprovals,
            },
          });
          expiredCount += 1;
        }

        return expiredCount;
      }, { isolationLevel: "Serializable" }),
    );
  }

  private async runSafely(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const expired = await this.expireDueRequests();
      if (expired > 0) {
        this.logger.log(`Expired ${expired} approval request(s).`);
      }
    } catch {
      // Do not log request or tenant identifiers. Due rows remain pending and
      // will be retried by the next sweep; mutation and audit are atomic.
      this.logger.error("Approval expiry sweep failed; due requests will be retried.");
    } finally {
      this.running = false;
    }
  }
}
