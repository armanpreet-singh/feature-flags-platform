import {
  applyDecorators,
  BadRequestException,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

import {
  BearerAuthGuard,
  type AuthenticatedRequest,
} from "../auth/bearer-auth.guard.js";
import {
  EndpointRateLimitGuard,
  ENDPOINT_RATE_LIMIT_METADATA,
  type EndpointRateLimitPolicy,
} from "../rate-limit/endpoint-rate-limit.guard.js";
import {
  MembershipAuthorizationService,
  type OrganizationMembershipContext,
  type OrganizationPermission,
} from "./membership-authorization.service.js";

export const ORGANIZATION_PERMISSION_METADATA =
  "feature-flags:organization-permission";

export interface OrganizationAuthorizationRequest
  extends AuthenticatedRequest {
  readonly params?: Readonly<Record<string, string | undefined>>;
  organizationMembership?: OrganizationMembershipContext;
}

@Injectable()
export class OrganizationPermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly membershipAuthorization: MembershipAuthorizationService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request =
      context.switchToHttp().getRequest<OrganizationAuthorizationRequest>();
    const principal = request.principal;

    if (
      !principal ||
      typeof principal.subject !== "string" ||
      principal.subject.trim().length === 0
    ) {
      throw new UnauthorizedException("A verified bearer principal is required.");
    }

    const permission = this.reflector.getAllAndOverride<OrganizationPermission>(
      ORGANIZATION_PERMISSION_METADATA,
      [context.getHandler(), context.getClass()],
    );
    if (!permission) {
      throw new ForbiddenException(
        "Organization permission metadata is required.",
      );
    }

    // Only a route path parameter selects the target organization. Body/query
    // values and Better Auth activeOrganizationId are not authorization data.
    const organizationId = request.params?.organizationId;
    if (
      typeof organizationId !== "string" ||
      organizationId.trim().length === 0
    ) {
      throw new BadRequestException(
        "The organizationId route parameter is required.",
      );
    }

    request.organizationMembership =
      await this.membershipAuthorization.requirePermission(
        principal,
        organizationId,
        permission,
      );
    return true;
  }
}

/**
 * Apply both guards in order: authenticate the bearer token first, then verify
 * membership/role against the requested organization. Routes must expose
 * an :organizationId path parameter.
 */
export function RequireOrganizationPermission(
  permission: OrganizationPermission,
  rateLimit?: EndpointRateLimitPolicy,
): MethodDecorator & ClassDecorator {
  if (rateLimit) {
    return applyDecorators(
      SetMetadata(ORGANIZATION_PERMISSION_METADATA, permission),
      SetMetadata(ENDPOINT_RATE_LIMIT_METADATA, rateLimit),
      UseGuards(BearerAuthGuard, EndpointRateLimitGuard, OrganizationPermissionGuard),
    );
  }
  return applyDecorators(
    SetMetadata(ORGANIZATION_PERMISSION_METADATA, permission),
    UseGuards(BearerAuthGuard, OrganizationPermissionGuard),
  );
}
