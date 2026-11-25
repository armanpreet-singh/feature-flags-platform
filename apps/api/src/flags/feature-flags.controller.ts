import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  InternalServerErrorException,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
} from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";

import { type AuthenticatedRequest } from "../auth/bearer-auth.guard.js";
import { RequireOrganizationPermission } from "../organizations/organization-permission.guard.js";
import { FeatureFlagService } from "./feature-flag.service.js";
import { ApprovalService } from "../approvals/approval.service.js";

@Controller("organizations/:organizationId/projects/:projectId/flags")
export class FeatureFlagsController {
  constructor(
    private readonly flags: FeatureFlagService,
    private readonly approvals: ApprovalService,
  ) {}

  @Get()
  @RequireOrganizationPermission("flag:read")
  listFlags(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
  ) {
    return this.flags.listFlags(
      this.requirePrincipal(request),
      organizationId,
      projectId,
    );
  }

  @Post()
  @RequireOrganizationPermission("flag:create")
  createFlag(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
    @Body() body: unknown,
  ) {
    return this.flags.createFlag(
      this.requirePrincipal(request),
      organizationId,
      projectId,
      body,
    );
  }

  @Get(":flagId")
  @RequireOrganizationPermission("flag:read")
  async getFlag(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
    @Param("flagId") flagId: string,
  ) {
    const flag = await this.flags.getFlag(
      this.requirePrincipal(request),
      organizationId,
      projectId,
      flagId,
    );
    if (!flag) throw new NotFoundException("Feature flag not found.");
    return flag;
  }

  @Patch(":flagId")
  @RequireOrganizationPermission("flag:update")
  async updateFlag(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
    @Param("flagId") flagId: string,
    @Body() body: unknown,
  ) {
    const flag = await this.flags.updateFlag(
      this.requirePrincipal(request),
      organizationId,
      projectId,
      flagId,
      body,
    );
    if (!flag) throw new NotFoundException("Feature flag not found.");
    return flag;
  }

  @Patch(":flagId/environments/:environmentId")
  @HttpCode(HttpStatus.ACCEPTED)
  @RequireOrganizationPermission("flag:update")
  updateEnvironmentConfiguration(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
    @Param("flagId") flagId: string,
    @Param("environmentId") environmentId: string,
    @Body() body: unknown,
  ) {
    // Configuration edits are proposals now; a different organization owner/admin
    // must approve before the state is applied.
    return this.approvals.requestConfigurationChange(
      this.requirePrincipal(request),
      organizationId,
      projectId,
      flagId,
      environmentId,
      body,
    );
  }

  @Delete(":flagId")
  @RequireOrganizationPermission("flag:archive")
  async archiveFlag(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
    @Param("flagId") flagId: string,
  ) {
    const flag = await this.flags.archiveFlag(
      this.requirePrincipal(request),
      organizationId,
      projectId,
      flagId,
    );
    if (!flag) throw new NotFoundException("Feature flag not found.");
    return flag;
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
