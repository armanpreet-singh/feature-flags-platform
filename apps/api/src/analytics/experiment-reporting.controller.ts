import {
  Controller,
  Get,
  Param,
  Query,
  Req,
  UnauthorizedException,
} from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";

import { type AuthenticatedRequest } from "../auth/bearer-auth.guard.js";
import { RequireOrganizationPermission } from "../organizations/organization-permission.guard.js";
import { EXPERIMENT_REPORT_READ_RATE_LIMIT } from "../rate-limit/policies.js";
import { ExperimentReportingService } from "./experiment-reporting.service.js";

@Controller(
  "organizations/:organizationId/projects/:projectId/environments/:environmentId/experiments",
)
export class ExperimentReportingController {
  constructor(private readonly reporting: ExperimentReportingService) {}

  @Get(":experimentId/report")
  @RequireOrganizationPermission("analytics:read", EXPERIMENT_REPORT_READ_RATE_LIMIT)
  getReport(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
    @Param("environmentId") environmentId: string,
    @Param("experimentId") experimentId: string,
    @Query() query: unknown,
  ) {
    return this.reporting.getReport(
      this.requirePrincipal(request),
      organizationId,
      projectId,
      environmentId,
      experimentId,
      query,
    );
  }

  private requirePrincipal(request: AuthenticatedRequest): ApplicationPrincipal {
    if (
      !request.principal ||
      typeof request.principal.subject !== "string" ||
      request.principal.subject.trim().length === 0
    ) {
      throw new UnauthorizedException("A verified bearer principal is required.");
    }
    return request.principal;
  }
}
