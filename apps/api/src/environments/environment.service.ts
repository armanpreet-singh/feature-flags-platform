import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";

import { PrismaService } from "../prisma/prisma.service.js";

const organizationIdSchema = z.string().trim().min(1).max(255);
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
    organizationId: organizationIdSchema,
    projectId: projectIdSchema,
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
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The organization ID must come from a trusted caller. Every operation
   * scopes the environment through its parent project; a project ID alone
   * is never treated as evidence of organization ownership.
   */
  async createEnvironment(input: unknown) {
    const parsed = parseInput(createEnvironmentSchema, input);

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const project = await transaction.project.findFirst({
          where: {
            id: parsed.projectId,
            organizationId: parsed.organizationId,
            archivedAt: null,
          },
          select: { id: true },
        });

        if (!project) {
          throw new NotFoundException("Project not found.");
        }

        return transaction.environment.create({
          data: {
            projectId: project.id,
            name: parsed.name,
            key: parsed.key,
            description: parsed.description ?? null,
          },
        });
      });
    } catch (error) {
      this.translateDatabaseError(error);
    }
  }

  async listEnvironments(organizationId: string, projectId: string) {
    const trustedOrganizationId = parseInput(
      organizationIdSchema,
      organizationId,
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
    organizationId: string,
    projectId: string,
    environmentId: string,
  ) {
    const trustedOrganizationId = parseInput(
      organizationIdSchema,
      organizationId,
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

  async updateEnvironment(
    organizationId: string,
    projectId: string,
    environmentId: string,
    input: unknown,
  ) {
    const trustedOrganizationId = parseInput(
      organizationIdSchema,
      organizationId,
    );
    const parentProjectId = parseInput(projectIdSchema, projectId);
    const id = parseInput(environmentIdSchema, environmentId);
    const changes: UpdateEnvironmentInput = parseInput(
      updateEnvironmentSchema,
      input,
    );
    const data = {
      ...(changes.name !== undefined ? { name: changes.name } : {}),
      ...(changes.key !== undefined ? { key: changes.key } : {}),
      ...(changes.description !== undefined
        ? { description: changes.description }
        : {}),
    };

    try {
      const result = await this.prisma.environment.updateMany({
        where: {
          id,
          projectId: parentProjectId,
          archivedAt: null,
          project: scopedProjectWhere(trustedOrganizationId),
        },
        data,
      });

      if (result.count === 0) return null;

      return this.prisma.environment.findFirst({
        where: {
          id,
          projectId: parentProjectId,
          archivedAt: null,
          project: scopedProjectWhere(trustedOrganizationId),
        },
      });
    } catch (error) {
      this.translateDatabaseError(error);
    }
  }

  /**
   * Archive is idempotent. Archived environments and their keys remain
   * reserved within the parent project; no physical delete is exposed.
   */
  async archiveEnvironment(
    organizationId: string,
    projectId: string,
    environmentId: string,
  ) {
    const trustedOrganizationId = parseInput(
      organizationIdSchema,
      organizationId,
    );
    const parentProjectId = parseInput(projectIdSchema, projectId);
    const id = parseInput(environmentIdSchema, environmentId);

    await this.prisma.environment.updateMany({
      where: {
        id,
        projectId: parentProjectId,
        archivedAt: null,
        // Archiving remains possible after the parent project is archived.
        // The organization predicate still prevents cross-tenant access.
        project: { is: { organizationId: trustedOrganizationId } },
      },
      data: { archivedAt: new Date() },
    });

    return this.prisma.environment.findFirst({
      where: {
        id,
        projectId: parentProjectId,
        project: { is: { organizationId: trustedOrganizationId } },
      },
    });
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
