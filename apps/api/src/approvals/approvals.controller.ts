import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";

import type { AuthenticatedRequest } from "../auth/bearer-auth.guard.js";
import { RequireOrganizationPermission } from "../organizations/organization-permission.guard.js";
import {
  APPROVAL_CANCELLATION_RATE_LIMIT,
  APPROVAL_DECISION_RATE_LIMIT,
  APPROVAL_POLICY_READ_RATE_LIMIT,
  APPROVAL_POLICY_WRITE_RATE_LIMIT,
  APPROVAL_REQUEST_READ_RATE_LIMIT,
} from "../rate-limit/policies.js";
import { ApprovalService } from "./approval.service.js";

@Controller("organizations/:organizationId/approval-requests")
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalService) {}

  @Get("policy")
  @RequireOrganizationPermission("approval:read", APPROVAL_POLICY_READ_RATE_LIMIT)
  getPolicy(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
  ) {
    return this.approvals.getPolicy(request.principal!, organizationId);
  }

  @Patch("policy")
  @RequireOrganizationPermission("approval:policy", APPROVAL_POLICY_WRITE_RATE_LIMIT)
  updatePolicy(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Body() body: unknown,
  ) {
    return this.approvals.updatePolicy(request.principal!, organizationId, body);
  }

  @Get()
  @RequireOrganizationPermission("flag:read", APPROVAL_REQUEST_READ_RATE_LIMIT)
  list(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Query() query: unknown,
  ) {
    return this.approvals.list(request.principal!, organizationId, query);
  }

  @Post(":approvalRequestId/approve")
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission("flag:read", APPROVAL_DECISION_RATE_LIMIT)
  approve(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("approvalRequestId") approvalRequestId: string,
  ) {
    return this.approvals.approve(request.principal!, organizationId, approvalRequestId);
  }

  @Post(":approvalRequestId/reject")
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission("flag:read", APPROVAL_DECISION_RATE_LIMIT)
  reject(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("approvalRequestId") approvalRequestId: string,
  ) {
    return this.approvals.reject(request.principal!, organizationId, approvalRequestId);
  }

  @Post(":approvalRequestId/cancel")
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission("flag:update", APPROVAL_CANCELLATION_RATE_LIMIT)
  cancel(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("approvalRequestId") approvalRequestId: string,
  ) {
    return this.approvals.cancel(request.principal!, organizationId, approvalRequestId);
  }

}
