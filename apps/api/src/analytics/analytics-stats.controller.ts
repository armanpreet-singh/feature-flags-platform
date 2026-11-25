import {
  Controller,
  Get,
  UnauthorizedException,
  Param,
  Query,
  Req,
} from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";

import { type AuthenticatedRequest } from "../auth/bearer-auth.guard.js";
import { RequireOrganizationPermission } from "../organizations/organization-permission.guard.js";
import { ANALYTICS_STATS_READ_RATE_LIMIT } from "../rate-limit/policies.js";
import { AnalyticsStatsService } from "./analytics-stats.service.js";

@Controller(
  "organizations/:organizationId/projects/:projectId/environments/:environmentId/analytics",
)
export class AnalyticsStatsController {
  constructor(private readonly analytics: AnalyticsStatsService) {}

  @Get("stats")
  @RequireOrganizationPermission("analytics:read", ANALYTICS_STATS_READ_RATE_LIMIT)
  getDailyStats(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
    @Param("environmentId") environmentId: string,
    @Query() query: unknown,
  ) {
    return this.analytics.getDailyStats(
      this.requirePrincipal(request),
      organizationId,
      projectId,
      environmentId,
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
