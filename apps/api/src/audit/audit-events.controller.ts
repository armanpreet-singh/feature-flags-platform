import {
  Controller,
  Get,
  Param,
  Query,
  Req,
} from "@nestjs/common";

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
    // RequireOrganizationPermission runs BearerAuthGuard first and guarantees
    // the verified principal is attached before this handler executes.
    return this.auditEvents.list(
      request.principal!,
      organizationId,
      query,
    );
  }
}
