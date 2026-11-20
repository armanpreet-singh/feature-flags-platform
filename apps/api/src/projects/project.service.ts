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
const projectNameSchema = z.string().trim().min(1).max(120);
const projectSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(63)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const createProjectSchema = z
  .object({
    name: projectNameSchema,
    slug: projectSlugSchema,
    description: z.string().trim().max(2_000).nullable().optional(),
  })
  .strict();

const updateProjectSchema = z
  .object({
    name: projectNameSchema.optional(),
    description: z.string().trim().max(2_000).nullable().optional(),
  })
  .strict()
  .refine(
    (value) => value.name !== undefined || value.description !== undefined,
  );

type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new BadRequestException("Project input is invalid.");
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
export class ProjectService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly membershipAuthorization: MembershipAuthorizationService,
  ) {}

  /**
   * Every operation authorizes the verified principal against canonical
   * auth.member. The organization ID is only a target selector; Prisma always
   * uses the organization ID returned by the membership check.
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

  async createProject(
    principal: ApplicationPrincipal,
    organizationId: string,
    input: unknown,
  ) {
    const trustedOrganizationId = await this.authorizedOrganizationId(
      principal,
      organizationId,
      "project:create",
    );
    const parsed = parseInput(createProjectSchema, input);

    try {
      return await this.prisma.project.create({
        data: {
          organizationId: trustedOrganizationId,
          name: parsed.name,
          slug: parsed.slug,
          description: parsed.description ?? null,
        },
      });
    } catch (error) {
      this.translateDatabaseError(error);
    }
  }

  async listProjects(
    principal: ApplicationPrincipal,
    organizationId: string,
  ) {
    const trustedOrganizationId = await this.authorizedOrganizationId(
      principal,
      organizationId,
      "project:read",
    );

    return this.prisma.project.findMany({
      where: {
        organizationId: trustedOrganizationId,
        archivedAt: null,
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    });
  }

  async getProject(
    principal: ApplicationPrincipal,
    organizationId: string,
    projectId: string,
  ) {
    const trustedOrganizationId = await this.authorizedOrganizationId(
      principal,
      organizationId,
      "project:read",
    );
    const id = parseInput(projectIdSchema, projectId);

    return this.prisma.project.findFirst({
      where: {
        id,
        organizationId: trustedOrganizationId,
        archivedAt: null,
      },
    });
  }

  async updateProject(
    principal: ApplicationPrincipal,
    organizationId: string,
    projectId: string,
    input: unknown,
  ) {
    const trustedOrganizationId = await this.authorizedOrganizationId(
      principal,
      organizationId,
      "project:update",
    );
    const id = parseInput(projectIdSchema, projectId);
    const changes: UpdateProjectInput = parseInput(updateProjectSchema, input);
    const data = {
      ...(changes.name !== undefined ? { name: changes.name } : {}),
      ...(changes.description !== undefined
        ? { description: changes.description }
        : {}),
    };

    const result = await this.prisma.project.updateMany({
      where: {
        id,
        organizationId: trustedOrganizationId,
        archivedAt: null,
      },
      data,
    });

    if (result.count === 0) return null;

    return this.prisma.project.findFirst({
      where: {
        id,
        organizationId: trustedOrganizationId,
        archivedAt: null,
      },
    });
  }

  /**
   * Archiving is idempotent. Archived rows and their slugs remain reserved;
   * this lifecycle service never physically deletes projects.
   */
  async archiveProject(
    principal: ApplicationPrincipal,
    organizationId: string,
    projectId: string,
  ) {
    const trustedOrganizationId = await this.authorizedOrganizationId(
      principal,
      organizationId,
      "project:archive",
    );
    const id = parseInput(projectIdSchema, projectId);

    await this.prisma.project.updateMany({
      where: {
        id,
        organizationId: trustedOrganizationId,
        archivedAt: null,
      },
      data: { archivedAt: new Date() },
    });

    return this.prisma.project.findFirst({
      where: {
        id,
        organizationId: trustedOrganizationId,
      },
    });
  }

  private translateDatabaseError(error: unknown): never {
    switch (getPrismaErrorCode(error)) {
      case "P2002":
        throw new ConflictException(
          "A project with this slug already exists in the organization.",
        );
      case "P2003":
        throw new NotFoundException("The organization does not exist.");
      default:
        throw error;
    }
  }
}
