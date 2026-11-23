import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";
import { parseEvaluationTargetingConfiguration } from "@feature-flags/contracts/evaluation";
import type { Prisma } from "../generated/prisma/client.js";
import { z } from "zod";

import {
  MembershipAuthorizationService,
  type OrganizationPermission,
} from "../organizations/membership-authorization.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { EvaluationEventStreamService } from "../evaluation/evaluation-event-stream.service.js";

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

const updateFlagSchema = z
  .object({
    name: flagNameSchema.optional(),
    description: z.string().trim().max(2_000).nullable().optional(),
  })
  .strict()
  .refine(
    (value) => value.name !== undefined || value.description !== undefined,
  );

const setEnvironmentConfigurationSchema = z
  .object({
    enabled: z.boolean().optional(),
    rolloutPercentage: z.number().int().min(0).max(100).optional(),
    targeting: z.unknown().optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.enabled !== undefined ||
      value.rolloutPercentage !== undefined ||
      value.targeting !== undefined,
  );

type UpdateFlagInput = z.infer<typeof updateFlagSchema>;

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
    private readonly eventStreams: EvaluationEventStreamService,
  ) {}

  /** Best-effort post-commit invalidation; subscriber failures never fail mutations. */
  private publishRefreshSafely(environmentId: string): void {
    try {
      this.eventStreams.publishRefresh(environmentId);
    } catch {
      // Real-time delivery is best-effort; the persisted configuration remains authoritative.
    }
  }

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
      const result = await this.prisma.$transaction(async (transaction) => {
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

        const createdFlag = await transaction.featureFlag.findUniqueOrThrow({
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
        return {
          flag: createdFlag,
          environmentIds: activeEnvironments.map((environment) => environment.id),
        };
      });

      // Publish only after the transaction has committed successfully.
      for (const environmentId of result.environmentIds) {
        this.publishRefreshSafely(environmentId);
      }
      return result.flag;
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

  async updateFlag(
    principal: ApplicationPrincipal,
    organizationId: string,
    projectId: string,
    flagId: string,
    input: unknown,
  ) {
    const trustedOrganizationId = await this.authorizedOrganizationId(
      principal,
      organizationId,
      "flag:update",
    );
    const parentProjectId = parseInput(projectIdSchema, projectId);
    const id = parseInput(flagIdSchema, flagId);
    const changes: UpdateFlagInput = parseInput(updateFlagSchema, input);
    const data = {
      ...(changes.name !== undefined ? { name: changes.name } : {}),
      ...(changes.description !== undefined
        ? { description: changes.description }
        : {}),
    };
    const where = {
      id,
      projectId: parentProjectId,
      archivedAt: null,
      project: {
        is: {
          organizationId: trustedOrganizationId,
          archivedAt: null,
        },
      },
    };

    const result = await this.prisma.featureFlag.updateMany({
      where,
      data,
    });
    if (result.count === 0) return null;

    return this.prisma.featureFlag.findFirst({
      where,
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

  /**
   * Update one environment's enabled switch, rollout percentage and/or
   * validated targeting document. Both parent records are resolved inside the
   * trusted organization/project before the unique config is upserted. A
   * percentage-only/targeting-only upsert stays disabled by default.
   */
  async setEnvironmentConfiguration(
    principal: ApplicationPrincipal,
    organizationId: string,
    projectId: string,
    flagId: string,
    environmentId: string,
    input: unknown,
  ) {
    const trustedOrganizationId = await this.authorizedOrganizationId(
      principal,
      organizationId,
      "flag:update",
    );
    const parentProjectId = parseInput(projectIdSchema, projectId);
    const id = parseInput(flagIdSchema, flagId);
    const targetEnvironmentId = parseInput(flagIdSchema, environmentId);
    const parsed = parseInput(setEnvironmentConfigurationSchema, input);
    const parsedTargeting =
      parsed.targeting === undefined
        ? undefined
        : parseEvaluationTargetingConfiguration(parsed.targeting);
    if (parsed.targeting !== undefined && parsedTargeting === null) {
      throw new BadRequestException("Targeting configuration is invalid.");
    }
    const targetingJson =
      parsedTargeting === undefined
        ? undefined
        : (JSON.parse(JSON.stringify(parsedTargeting)) as Prisma.InputJsonValue);

    const configuration = await this.prisma.$transaction(async (transaction) => {
      const flag = await transaction.featureFlag.findFirst({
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
        select: { id: true, projectId: true },
      });
      if (!flag) return null;

      const environment = await transaction.environment.findFirst({
        where: {
          id: targetEnvironmentId,
          projectId: flag.projectId,
          archivedAt: null,
        },
        select: { id: true },
      });
      if (!environment) return null;

      return transaction.flagEnvironmentConfig.upsert({
        where: {
          flagId_environmentId: {
            flagId: flag.id,
            environmentId: environment.id,
          },
        },
        create: {
          projectId: flag.projectId,
          flagId: flag.id,
          environmentId: environment.id,
          enabled: parsed.enabled ?? false,
          rolloutPercentage: parsed.rolloutPercentage ?? 100,
          ...(targetingJson !== undefined ? { targeting: targetingJson } : {}),
        },
        update: {
          ...(parsed.enabled !== undefined ? { enabled: parsed.enabled } : {}),
          ...(parsed.rolloutPercentage !== undefined
            ? { rolloutPercentage: parsed.rolloutPercentage }
            : {}),
          ...(targetingJson !== undefined ? { targeting: targetingJson } : {}),
        },
        include: {
          environment: {
            select: { id: true, key: true, name: true },
          },
        },
      });
    });

    if (configuration) {
      this.publishRefreshSafely(targetEnvironmentId);
    }
    return configuration;
  }

  /**
   * Soft-archive a flag without deleting its configuration history or freeing
   * its project-scoped key. Repeated archive requests preserve the first
   * archivedAt timestamp. Child flags may still be archived after the parent
   * project is archived, matching the environment lifecycle contract.
   */
  async archiveFlag(
    principal: ApplicationPrincipal,
    organizationId: string,
    projectId: string,
    flagId: string,
  ) {
    const trustedOrganizationId = await this.authorizedOrganizationId(
      principal,
      organizationId,
      "flag:archive",
    );
    const parentProjectId = parseInput(projectIdSchema, projectId);
    const id = parseInput(flagIdSchema, flagId);

    const result = await this.prisma.$transaction(async (transaction) => {
      const archived = await transaction.featureFlag.updateMany({
        where: {
          id,
          projectId: parentProjectId,
          archivedAt: null,
          project: {
            is: { organizationId: trustedOrganizationId },
          },
        },
        data: { archivedAt: new Date() },
      });

      const flag = await transaction.featureFlag.findFirst({
        where: {
          id,
          projectId: parentProjectId,
          project: {
            is: { organizationId: trustedOrganizationId },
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

      if (archived.count === 0 || !flag) {
        return { flag, environmentIds: [] as string[] };
      }

      const activeEnvironments = await transaction.environment.findMany({
        where: {
          projectId: parentProjectId,
          archivedAt: null,
        },
        select: { id: true },
      });
      return {
        flag,
        environmentIds: activeEnvironments.map((environment) => environment.id),
      };
    });

    // Archival is an evaluation-affecting change for every active project environment.
    for (const environmentId of result.environmentIds) {
      this.publishRefreshSafely(environmentId);
    }
    return result.flag;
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
