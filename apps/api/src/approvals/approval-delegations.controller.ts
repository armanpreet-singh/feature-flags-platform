import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
} from "@nestjs/common";

import type { AuthenticatedRequest } from "../auth/bearer-auth.guard.js";
import { RequireOrganizationPermission } from "../organizations/organization-permission.guard.js";
import {
  APPROVAL_DELEGATION_READ_RATE_LIMIT,
  APPROVAL_DELEGATION_WRITE_RATE_LIMIT,
} from "../rate-limit/policies.js";
import { ApprovalDelegationService } from "./approval-delegation.service.js";

@Controller("organizations/:organizationId/approval-delegations")
export class ApprovalDelegationsController {
  constructor(private readonly delegations: ApprovalDelegationService) {}

  @Get()
  @RequireOrganizationPermission("flag:read", APPROVAL_DELEGATION_READ_RATE_LIMIT)
  list(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
  ) {
    return this.delegations.list(request.principal!, organizationId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireOrganizationPermission("approval:delegate", APPROVAL_DELEGATION_WRITE_RATE_LIMIT)
  create(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Body() body: unknown,
  ) {
    return this.delegations.create(request.principal!, organizationId, body);
  }

  @Post(":delegationId/accept")
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission("flag:read", APPROVAL_DELEGATION_WRITE_RATE_LIMIT)
  accept(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("delegationId") delegationId: string,
  ) {
    return this.delegations.accept(request.principal!, organizationId, delegationId);
  }

  @Post(":delegationId/decline")
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission("flag:read", APPROVAL_DELEGATION_WRITE_RATE_LIMIT)
  decline(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("delegationId") delegationId: string,
  ) {
    return this.delegations.decline(request.principal!, organizationId, delegationId);
  }

  @Post(":delegationId/revoke")
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission("flag:read", APPROVAL_DELEGATION_WRITE_RATE_LIMIT)
  revoke(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("delegationId") delegationId: string,
  ) {
    return this.delegations.revoke(request.principal!, organizationId, delegationId);
  }
}
