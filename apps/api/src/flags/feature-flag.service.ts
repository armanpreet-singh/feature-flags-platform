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
import { PrismaService } from "../prisma/prisma.service.js";

const projectIdSchema = z.string().uuid();
const flagIdSchema = z.string().uuid();
const flagKeySchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(63)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const flagNameSchema = z.string().trim().min(1).max(120);

const createFlagSchema = z
  .object({
    key: flagKeySchema,
    name: flagNameSchema,
    description: z.string().trim().max(2_000).nullable().optional(),
  })
  .strict();

function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new BadRequestException("Feature flag input is invalid.");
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

@Injectable()
export class FeatureFlagService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly membershipAuthorization: MembershipAuthorizationService,
  ) {}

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

  /**
   * Create a project-owned Boolean flag and initialize a disabled configuration
   * for every active environment that belongs to the project at creation time.
   * Archived environments are intentionally excluded. Later-created
   * environments have no row until a subsequent configuration operation; a
   * missing configuration remains a safe disabled state.
   */
  async createFlag(
    principal: ApplicationPrincipal,
    organizationId: string,
    projectId: string,
    input: unknown,
  ) {
    const trustedOrganizationId = await this.authorizedOrganizationId(
      principal,
      organizationId,
      "flag:create",
    );
    const parentProjectId = parseInput(projectIdSchema, projectId);
    const parsed = parseInput(createFlagSchema, input);

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const project = await transaction.project.findFirst({
          where: {
            id: parentProjectId,
            organizationId: trustedOrganizationId,
            archivedAt: null,
          },
          select: { id: true },
        });

        if (!project) {
          throw new NotFoundException("Project not found.");
        }

        const activeEnvironments = await transaction.environment.findMany({
          where: {
            projectId: project.id,
            archivedAt: null,
          },
          select: { id: true },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        });

        const flag = await transaction.featureFlag.create({
          data: {
            projectId: project.id,
            key: parsed.key,
            name: parsed.name,
            description: parsed.description ?? null,
          },
        });

        if (activeEnvironments.length > 0) {
          await transaction.flagEnvironmentConfig.createMany({
            data: activeEnvironments.map((environment) => ({
              projectId: project.id,
              flagId: flag.id,
              environmentId: environment.id,
              enabled: false,
            })),
          });
        }

        return transaction.featureFlag.findUniqueOrThrow({
          where: { id: flag.id },
          include: {
            environmentConfigs: {
              where: { environment: { is: { archivedAt: null } } },
              orderBy: [{ environmentId: "asc" }],
              include: {
                environment: {
                  select: { id: true, key: true, name: true },
                },
              },
            },
          },
        });
      });
    } catch (error) {
      this.translateDatabaseError(error);
    }
  }

  async listFlags(
    principal: ApplicationPrincipal,
    organizationId: string,
    projectId: string,
  ) {
    const trustedOrganizationId = await this.authorizedOrganizationId(
      principal,
      organizationId,
      "flag:read",
    );
    const parentProjectId = parseInput(projectIdSchema, projectId);

    return this.prisma.featureFlag.findMany({
      where: {
        projectId: parentProjectId,
        archivedAt: null,
        project: {
          is: {
            organizationId: trustedOrganizationId,
            archivedAt: null,
          },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      include: {
        environmentConfigs: {
          where: { environment: { is: { archivedAt: null } } },
          orderBy: [{ environmentId: "asc" }],
          include: {
            environment: {
              select: { id: true, key: true, name: true },
            },
          },
        },
      },
    });
  }

  async getFlag(
    principal: ApplicationPrincipal,
    organizationId: string,
    projectId: string,
    flagId: string,
  ) {
    const trustedOrganizationId = await this.authorizedOrganizationId(
      principal,
      organizationId,
      "flag:read",
    );
    const parentProjectId = parseInput(projectIdSchema, projectId);
    const id = parseInput(flagIdSchema, flagId);

    return this.prisma.featureFlag.findFirst({
      where: {
        id,
        projectId: parentProjectId,
        archivedAt: null,
        project: {
          is: {
            organizationId: trustedOrganizationId,
            archivedAt: null,
          },
        },
      },
      include: {
        environmentConfigs: {
          where: { environment: { is: { archivedAt: null } } },
          orderBy: [{ environmentId: "asc" }],
          include: {
            environment: {
              select: { id: true, key: true, name: true },
            },
          },
        },
      },
    });
  }

  private translateDatabaseError(error: unknown): never {
    switch (getPrismaErrorCode(error)) {
      case "P2002":
        throw new ConflictException(
          "A feature flag with this key already exists in the project.",
        );
      case "P2003":
        throw new NotFoundException(
          "The project or one of its environments no longer exists.",
        );
      default:
        throw error;
    }
  }
}
