import { createHash, randomBytes } from "node:crypto";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";
import { z } from "zod";

import { MembershipAuthorizationService } from "../organizations/membership-authorization.service.js";
import { retrySerializableTransaction } from "../prisma/serializable-transaction.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { AuditService, userAuditActor, type AuditSnapshot } from "../audit/audit.service.js";

const projectIdSchema = z.string().uuid();
const environmentIdSchema = z.string().uuid();
const credentialIdSchema = z.string().uuid();
const createCredentialSchema = z.object({
  name: z.string().trim().min(1).max(120),
}).strict();
const EVALUATION_TOKEN_PATTERN = /^ff_eval_[A-Za-z0-9_-]{43}$/;

function credentialAuditState(credential: { name: string; revokedAt: Date | null }): AuditSnapshot {
  return { name: credential.name, revokedAt: credential.revokedAt?.toISOString() ?? null };
}

function parseInput<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new BadRequestException("Evaluation credential input is invalid.");
  }
  return result.data;
}

export function hashEvaluationCredential(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

@Injectable()
export class EvaluationCredentialService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly membershipAuthorization: MembershipAuthorizationService,
    private readonly audit: AuditService,
  ) {}

  /** Return the random token once; only its SHA-256 hash is stored. */
  async issue(
    principal: ApplicationPrincipal,
    organizationId: string,
    projectId: string,
    environmentId: string,
    input: unknown,
  ) {
    const membership = await this.membershipAuthorization.requirePermission(
      principal,
      organizationId,
      "environment:update",
    );
    const parentProjectId = parseInput(projectIdSchema, projectId);
    const targetEnvironmentId = parseInput(environmentIdSchema, environmentId);
    const parsed = parseInput(createCredentialSchema, input);

    const environment = await this.prisma.environment.findFirst({
      where: {
        id: targetEnvironmentId,
        projectId: parentProjectId,
        archivedAt: null,
        project: {
          is: {
            organizationId: membership.organizationId,
            archivedAt: null,
          },
        },
      },
      select: {
        id: true,
        project: { select: { organizationId: true } },
      },
    });
    if (!environment) {
      throw new NotFoundException("Active project environment not found.");
    }

    const token = `ff_eval_${randomBytes(32).toString("base64url")}`;
    const credential = await retrySerializableTransaction(() => this.prisma.$transaction(async (transaction) => {
      const created = await transaction.evaluationCredential.create({
        data: {
          environmentId: environment.id,
          name: parsed.name,
          tokenHash: hashEvaluationCredential(token),
        },
        select: {
          id: true,
          environmentId: true,
          name: true,
          createdAt: true,
          revokedAt: true,
        },
      });
      await this.audit.record(transaction, {
        organizationId: membership.organizationId,
        projectId: parentProjectId,
        environmentId: environment.id,
        actor: userAuditActor(principal),
        action: "evaluation_credential.issued",
        resourceType: "evaluation_credential",
        resourceId: created.id,
        afterState: credentialAuditState(created),
      });
      return created;
    }, { isolationLevel: "Serializable" }));

    // Preserve the existing response contract. The bearer token is returned once;
    // neither it nor its hash appears in the audit record.
    return {
      id: credential.id,
      environmentId: credential.environmentId,
      name: credential.name,
      createdAt: credential.createdAt,
      token,
    };
  }

  /** Idempotent revocation constrained by organization, project and environment. */
  async revoke(
    principal: ApplicationPrincipal,
    organizationId: string,
    projectId: string,
    environmentId: string,
    credentialId: string,
  ): Promise<boolean> {
    const membership = await this.membershipAuthorization.requirePermission(
      principal,
      organizationId,
      "environment:update",
    );
    const parentProjectId = parseInput(projectIdSchema, projectId);
    const targetEnvironmentId = parseInput(environmentIdSchema, environmentId);
    const id = parseInput(credentialIdSchema, credentialId);

    return retrySerializableTransaction(() => this.prisma.$transaction(async (transaction) => {
      const where = {
        id,
        environmentId: targetEnvironmentId,
        revokedAt: null,
        environment: {
          is: {
            id: targetEnvironmentId,
            projectId: parentProjectId,
            project: { is: { organizationId: membership.organizationId } },
          },
        },
      };
      const before = await transaction.evaluationCredential.findFirst({
        where,
        select: { id: true, name: true, revokedAt: true },
      });
      if (!before) return false;

      const after = await transaction.evaluationCredential.update({
        where: { id },
        data: { revokedAt: new Date() },
        select: { id: true, name: true, revokedAt: true },
      });
      await this.audit.record(transaction, {
        organizationId: membership.organizationId,
        projectId: parentProjectId,
        environmentId: targetEnvironmentId,
        actor: userAuditActor(principal),
        action: "evaluation_credential.revoked",
        resourceType: "evaluation_credential",
        resourceId: id,
        beforeState: credentialAuditState(before),
        afterState: credentialAuditState(after),
        metadata: { changedFields: ["revokedAt"] },
      });
      return true;
    }, { isolationLevel: "Serializable" }));
  }

  /** Database outages propagate as 5xx; they are never disguised as bad credentials. */
  async resolveEnvironmentId(token: unknown): Promise<string | null> {
    if (typeof token !== "string" || !EVALUATION_TOKEN_PATTERN.test(token)) {
      return null;
    }
    const credential = await this.prisma.evaluationCredential
      .findFirst({
        where: {
          tokenHash: hashEvaluationCredential(token),
          revokedAt: null,
          environment: {
            is: {
              archivedAt: null,
              project: { is: { archivedAt: null } },
            },
          },
        },
        select: { environmentId: true },
      })
      .catch(() => {
        throw new ServiceUnavailableException(
          "Evaluation authentication is temporarily unavailable.",
        );
      });
    return credential?.environmentId ?? null;
  }

  /**
   * Batch-revalidate stream scopes with one bounded database query.
   * Only credential digests and their derived environment IDs are accepted.
   */
  async findActiveCredentialScopes(
    scopes: readonly { readonly tokenHash: string; readonly environmentId: string }[],
  ): Promise<ReadonlySet<string>> {
    const validScopes = scopes.filter(
      ({ tokenHash, environmentId }) =>
        /^[a-f0-9]{64}$/.test(tokenHash) &&
        environmentIdSchema.safeParse(environmentId).success,
    );
    if (validScopes.length === 0) return new Set();

    const tokenHashes = [...new Set(validScopes.map((scope) => scope.tokenHash))];
    const credentials = await this.prisma.evaluationCredential
      .findMany({
        where: {
          tokenHash: { in: tokenHashes },
          revokedAt: null,
          environment: {
            is: {
              archivedAt: null,
              project: { is: { archivedAt: null } },
            },
          },
        },
        select: { tokenHash: true, environmentId: true },
      })
      .catch(() => {
        throw new ServiceUnavailableException(
          "Evaluation stream authorization is temporarily unavailable.",
        );
      });

    return new Set(
      credentials.map(
        (credential) => `${credential.tokenHash}:${credential.environmentId}`,
      ),
    );
  }
}
