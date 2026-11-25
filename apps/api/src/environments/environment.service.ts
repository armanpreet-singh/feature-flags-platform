import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";
import { z } from "zod";

import {
  MembershipAuthorizationService,
  type OrganizationPermission,
} from "../organizations/membership-authorization.service.js";
import { retrySerializableTransaction } from "../prisma/serializable-transaction.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { AuditService, userAuditActor, type AuditSnapshot } from "../audit/audit.service.js";

const projectIdSchema = z.string().uuid();
const environmentIdSchema = z.string().uuid();
const environmentNameSchema = z.string().trim().min(1).max(120);
const environmentKeySchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(63)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const createEnvironmentSchema = z
  .object({
    name: environmentNameSchema,
    key: environmentKeySchema,
    description: z.string().trim().max(2_000).nullable().optional(),
  })
  .strict();

const updateEnvironmentSchema = z
  .object({
    name: environmentNameSchema.optional(),
    key: environmentKeySchema.optional(),
    description: z.string().trim().max(2_000).nullable().optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.name !== undefined ||
      value.key !== undefined ||
      value.description !== undefined,
  );

type UpdateEnvironmentInput = z.infer<typeof updateEnvironmentSchema>;

function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new BadRequestException("Environment input is invalid.");
  }
  return result.data;
}

function getPrismaErrorCode(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }
  return undefined;
}

function environmentAuditState(environment: { name: string; key: string; archivedAt: Date | null }): AuditSnapshot {
  return { name: environment.name, key: environment.key, archivedAt: environment.archivedAt?.toISOString() ?? null };
}

function scopedProjectWhere(organizationId: string) {
  return {
    is: {
      organizationId,
      archivedAt: null,
    },
  };
}

@Injectable()
export class EnvironmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly membershipAuthorization: MembershipAuthorizationService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Resolve permission for every operation from the verified principal and
   * canonical auth.member. Use only the returned organization ID in queries.
   */
  private async authorizedOrganizationId(
    principal: ApplicationPrincipal,
    organizationId: string,
    permission: OrganizationPermission,
  ): Promise<string> {
    const membership = await this.membershipAuthorization.requirePermission(
      principal,
      organizationId,
      permission,
    );
    return membership.organizationId;
  }


  async createEnvironment(principal: ApplicationPrincipal, organizationId: string, projectId: string, input: unknown) {
    const trustedOrganizationId = await this.authorizedOrganizationId(principal, organizationId, "environment:create");
    const parentProjectId = parseInput(projectIdSchema, projectId);
    const parsed = parseInput(createEnvironmentSchema, input);
    try {
      return await retrySerializableTransaction(() => this.prisma.$transaction(async (transaction) => {
        const project = await transaction.project.findFirst({
          where: { id: parentProjectId, organizationId: trustedOrganizationId, archivedAt: null },
          select: { id: true },
        });
        if (!project) throw new NotFoundException("Project not found.");
        const environment = await transaction.environment.create({ data: {
          projectId: project.id, name: parsed.name, key: parsed.key, description: parsed.description ?? null,
        }});
        await this.audit.record(transaction, {
          organizationId: trustedOrganizationId, projectId: project.id, environmentId: environment.id,
          actor: userAuditActor(principal), action: "environment.created",
          resourceType: "environment", resourceId: environment.id,
          afterState: environmentAuditState(environment),
        });
        return environment;
      }, { isolationLevel: "Serializable" }));
    } catch (error) { this.translateDatabaseError(error); }
  }

  async listEnvironments(
    principal: ApplicationPrincipal,
    organizationId: string,
    projectId: string,
  ) {
    const trustedOrganizationId = await this.authorizedOrganizationId(
      principal,
      organizationId,
      "environment:read",
    );
    const parentProjectId = parseInput(projectIdSchema, projectId);

    return this.prisma.environment.findMany({
      where: {
        projectId: parentProjectId,
        archivedAt: null,
        project: scopedProjectWhere(trustedOrganizationId),
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
  }

  async getEnvironment(
    principal: ApplicationPrincipal,
    organizationId: string,
    projectId: string,
    environmentId: string,
  ) {
    const trustedOrganizationId = await this.authorizedOrganizationId(
      principal,
      organizationId,
      "environment:read",
    );
    const parentProjectId = parseInput(projectIdSchema, projectId);
    const id = parseInput(environmentIdSchema, environmentId);

    return this.prisma.environment.findFirst({
      where: {
        id,
        projectId: parentProjectId,
        archivedAt: null,
        project: scopedProjectWhere(trustedOrganizationId),
      },
    });
  }


  async updateEnvironment(principal: ApplicationPrincipal, organizationId: string, projectId: string, environmentId: string, input: unknown) {
    const trustedOrganizationId = await this.authorizedOrganizationId(principal, organizationId, "environment:update");
    const parentProjectId = parseInput(projectIdSchema, projectId);
    const id = parseInput(environmentIdSchema, environmentId);
    const changes: UpdateEnvironmentInput = parseInput(updateEnvironmentSchema, input);
    const data = {
      ...(changes.name !== undefined ? { name: changes.name } : {}),
      ...(changes.key !== undefined ? { key: changes.key } : {}),
      ...(changes.description !== undefined ? { description: changes.description } : {}),
    };
    const where = { id, projectId: parentProjectId, archivedAt: null, project: scopedProjectWhere(trustedOrganizationId) };
    try {
      return await retrySerializableTransaction(() => this.prisma.$transaction(async (transaction) => {
        const before = await transaction.environment.findFirst({ where });
        if (!before) return null;
        const changedFields: string[] = [];
        if (changes.name !== undefined && before.name !== changes.name) changedFields.push("name");
        if (changes.key !== undefined && before.key !== changes.key) changedFields.push("key");
        if (changes.description !== undefined && before.description !== changes.description) changedFields.push("description");
        if (changedFields.length === 0) return before;
        const after = await transaction.environment.update({ where: { id }, data });
        await this.audit.record(transaction, {
          organizationId: trustedOrganizationId, projectId: parentProjectId, environmentId: id,
          actor: userAuditActor(principal), action: "environment.updated",
          resourceType: "environment", resourceId: id,
          beforeState: environmentAuditState(before), afterState: environmentAuditState(after),
          metadata: { changedFields },
        });
        return after;
      }, { isolationLevel: "Serializable" }));
    } catch (error) { this.translateDatabaseError(error); }
  }

  /**
   * Archive is idempotent. Archived environments and their keys remain
   * reserved within the parent project; no physical delete is exposed.
   */

  async archiveEnvironment(principal: ApplicationPrincipal, organizationId: string, projectId: string, environmentId: string) {
    const trustedOrganizationId = await this.authorizedOrganizationId(principal, organizationId, "environment:archive");
    const parentProjectId = parseInput(projectIdSchema, projectId);
    const id = parseInput(environmentIdSchema, environmentId);
    return retrySerializableTransaction(() => this.prisma.$transaction(async (transaction) => {
      const where = { id, projectId: parentProjectId, project: { is: { organizationId: trustedOrganizationId } } };
      const before = await transaction.environment.findFirst({ where });
      if (!before || before.archivedAt !== null) return before;
      const after = await transaction.environment.update({ where: { id }, data: { archivedAt: new Date() } });
      await this.audit.record(transaction, {
        organizationId: trustedOrganizationId, projectId: parentProjectId, environmentId: id,
        actor: userAuditActor(principal), action: "environment.archived",
        resourceType: "environment", resourceId: id,
        beforeState: environmentAuditState(before), afterState: environmentAuditState(after),
        metadata: { changedFields: ["archivedAt"] },
      });
      return after;
    }, { isolationLevel: "Serializable" }));
  }

  private translateDatabaseError(error: unknown): never {
    switch (getPrismaErrorCode(error)) {
      case "P2002":
        throw new ConflictException(
          "An environment with this key already exists in the project.",
        );
      case "P2003":
        throw new NotFoundException("The project does not exist.");
      default:
        throw error;
    }
  }
}
