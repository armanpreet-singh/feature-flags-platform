import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
} from "@nestjs/common";

import type { AuthenticatedRequest } from "../auth/bearer-auth.guard.js";
import { RequireOrganizationPermission } from "../organizations/organization-permission.guard.js";
import {
  APPROVAL_DECISION_RATE_LIMIT,
  APPROVAL_READ_RATE_LIMIT,
} from "../rate-limit/policies.js";
import { ApprovalService } from "./approval.service.js";

@Controller("organizations/:organizationId/approval-requests")
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalService) {}

  @Get()
  @RequireOrganizationPermission("approval:read", APPROVAL_READ_RATE_LIMIT)
  list(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Query() query: unknown,
  ) {
    return this.approvals.list(request.principal!, organizationId, query);
  }

  @Post(":approvalRequestId/approve")
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission("approval:decide", APPROVAL_DECISION_RATE_LIMIT)
  approve(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("approvalRequestId") approvalRequestId: string,
  ) {
    return this.approvals.approve(request.principal!, organizationId, approvalRequestId);
  }

  @Post(":approvalRequestId/reject")
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission("approval:decide", APPROVAL_DECISION_RATE_LIMIT)
  reject(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("approvalRequestId") approvalRequestId: string,
  ) {
    return this.approvals.reject(request.principal!, organizationId, approvalRequestId);
  }
}
