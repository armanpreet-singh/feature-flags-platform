import { Injectable } from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";
import type { AuditActor } from "@feature-flags/contracts/audit";
import type { Prisma } from "../generated/prisma/client.js";

export type AuditSnapshot = Prisma.InputJsonObject;
export type AuditMetadata = Prisma.InputJsonObject;

export interface AuditWrite {
  readonly organizationId: string;
  readonly projectId?: string;
  readonly environmentId?: string;
  readonly actor: AuditActor;
  readonly action: string;
  readonly resourceType: string;
  readonly resourceId: string;
  readonly beforeState?: AuditSnapshot;
  readonly afterState?: AuditSnapshot;
  readonly metadata?: AuditMetadata;
}

/** Use only the verified JWT subject; profile claims are intentionally ignored. */
export function userAuditActor(principal: ApplicationPrincipal): AuditActor {
  return { type: "user", id: principal.subject };
}

/** The caller's transaction client is required so a failed audit insert rolls back the mutation. */
@Injectable()
export class AuditService {
  async record(transaction: Prisma.TransactionClient, event: AuditWrite): Promise<void> {
    await transaction.auditEvent.create({
      data: {
        organizationId: event.organizationId,
        projectId: event.projectId ?? null,
        environmentId: event.environmentId ?? null,
        actorType: event.actor.type,
        actorId: event.actor.id,
        action: event.action,
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        ...(event.beforeState !== undefined ? { beforeState: event.beforeState } : {}),
        ...(event.afterState !== undefined ? { afterState: event.afterState } : {}),
        metadata: event.metadata ?? {},
      },
    });
  }
}
