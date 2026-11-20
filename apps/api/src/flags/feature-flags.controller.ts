import {
  Body,
  Controller,
  Get,
  InternalServerErrorException,
  NotFoundException,
  Param,
  Post,
  Req,
} from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";

import { type AuthenticatedRequest } from "../auth/bearer-auth.guard.js";
import { RequireOrganizationPermission } from "../organizations/organization-permission.guard.js";
import { FeatureFlagService } from "./feature-flag.service.js";

@Controller("organizations/:organizationId/projects/:projectId/flags")
export class FeatureFlagsController {
  constructor(private readonly flags: FeatureFlagService) {}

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
