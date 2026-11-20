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
import { ProjectService } from "./project.service.js";

@Controller("organizations/:organizationId/projects")
export class ProjectsController {
  constructor(private readonly projects: ProjectService) {}

  @Get()
  @RequireOrganizationPermission("project:read")
  listProjects(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
  ) {
    return this.projects.listProjects(
      this.requirePrincipal(request),
      organizationId,
    );
  }

  @Post()
  @RequireOrganizationPermission("project:create")
  createProject(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Body() body: unknown,
  ) {
    return this.projects.createProject(
      this.requirePrincipal(request),
      organizationId,
      body,
    );
  }

  @Get(":projectId")
  @RequireOrganizationPermission("project:read")
  async getProject(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
  ) {
    const project = await this.projects.getProject(
      this.requirePrincipal(request),
      organizationId,
      projectId,
    );
    if (!project) throw new NotFoundException("Project not found.");
    return project;
  }

  @Patch(":projectId")
  @RequireOrganizationPermission("project:update")
  async updateProject(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
    @Body() body: unknown,
  ) {
    const project = await this.projects.updateProject(
      this.requirePrincipal(request),
      organizationId,
      projectId,
      body,
    );
    if (!project) throw new NotFoundException("Project not found.");
    return project;
  }

  @Delete(":projectId")
  @RequireOrganizationPermission("project:archive")
  async archiveProject(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
  ) {
    const project = await this.projects.archiveProject(
      this.requirePrincipal(request),
      organizationId,
      projectId,
    );
    if (!project) throw new NotFoundException("Project not found.");
    return project;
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
