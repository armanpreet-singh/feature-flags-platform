import {
  Body,
  Controller,
  Delete,
  Get,
  InternalServerErrorException,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
} from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";

import {
  type AuthenticatedRequest,
} from "../auth/bearer-auth.guard.js";
import { RequireOrganizationPermission } from "../organizations/organization-permission.guard.js";
import { EnvironmentService } from "./environment.service.js";

@Controller(
  "organizations/:organizationId/projects/:projectId/environments",
)
export class EnvironmentsController {
  constructor(private readonly environments: EnvironmentService) {}

  @Get()
  @RequireOrganizationPermission("environment:read")
  listEnvironments(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
  ) {
    return this.environments.listEnvironments(
      this.requirePrincipal(request),
      organizationId,
      projectId,
    );
  }

  @Post()
  @RequireOrganizationPermission("environment:create")
  createEnvironment(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
    @Body() body: unknown,
  ) {
    return this.environments.createEnvironment(
      this.requirePrincipal(request),
      organizationId,
      projectId,
      body,
    );
  }

  @Get(":environmentId")
  @RequireOrganizationPermission("environment:read")
  async getEnvironment(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
    @Param("environmentId") environmentId: string,
  ) {
    const environment = await this.environments.getEnvironment(
      this.requirePrincipal(request),
      organizationId,
      projectId,
      environmentId,
    );
    if (!environment) throw new NotFoundException("Environment not found.");
    return environment;
  }

  @Patch(":environmentId")
  @RequireOrganizationPermission("environment:update")
  async updateEnvironment(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
    @Param("environmentId") environmentId: string,
    @Body() body: unknown,
  ) {
    const environment = await this.environments.updateEnvironment(
      this.requirePrincipal(request),
      organizationId,
      projectId,
      environmentId,
      body,
    );
    if (!environment) throw new NotFoundException("Environment not found.");
    return environment;
  }

  @Delete(":environmentId")
  @RequireOrganizationPermission("environment:archive")
  async archiveEnvironment(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
    @Param("environmentId") environmentId: string,
  ) {
    const environment = await this.environments.archiveEnvironment(
      this.requirePrincipal(request),
      organizationId,
      projectId,
      environmentId,
    );
    if (!environment) throw new NotFoundException("Environment not found.");
    return environment;
  }

  private requirePrincipal(
    request: AuthenticatedRequest,
  ): ApplicationPrincipal {
    if (
      !request.principal ||
      typeof request.principal.subject !== "string" ||
      request.principal.subject.trim().length === 0
    ) {
      throw new InternalServerErrorException(
        "Authenticated principal was not attached by the guards.",
      );
    }
    return request.principal;
  }
}
