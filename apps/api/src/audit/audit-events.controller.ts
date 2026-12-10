import {
  Controller,
  Get,
  Param,
  UnauthorizedException,
  Query,
  Req,
} from "@nestjs/common";

import { type AuthenticatedRequest } from "../auth/bearer-auth.guard.js";
import { RequireOrganizationPermission } from "../organizations/organization-permission.guard.js";
import { AUDIT_EVENTS_READ_RATE_LIMIT } from "../rate-limit/policies.js";
import { AuditEventsService } from "./audit-events.service.js";

@Controller("organizations/:organizationId/audit-events")
export class AuditEventsController {
  constructor(private readonly auditEvents: AuditEventsService) {}

  @Get()
  @RequireOrganizationPermission("audit:read", AUDIT_EVENTS_READ_RATE_LIMIT)
  list(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Query() query: unknown,
  ) {
    // RequireOrganizationPermission runs BearerAuthGuard first and guarantees
    // the verified principal is attached before this handler executes.
    const principal = request.principal;
    if (!principal) {
      throw new UnauthorizedException("A verified principal is required.");
    }
    return this.auditEvents.list(principal, organizationId, query);
  }
}
