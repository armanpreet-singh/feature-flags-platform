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
import { AuditEventsService } from "./audit-events.service.js";

@Controller("organizations/:organizationId/audit-events")
export class AuditEventsController {
  constructor(private readonly auditEvents: AuditEventsService) {}

  @Get()
  @RequireOrganizationPermission("audit:read")
  list(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Query() query: unknown,
  ) {
    return this.auditEvents.list(
      this.requirePrincipal(request),
      organizationId,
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
