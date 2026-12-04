import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";
import { z } from "zod";

import { PrismaService } from "../prisma/prisma.service.js";

export const ORGANIZATION_PERMISSIONS = [
  "organization:read",
  "organization:update",
  "organization:delete",
  "project:read",
  "project:create",
  "project:update",
  "project:archive",
  "environment:read",
  "environment:create",
  "environment:update",
  "environment:archive",
  "flag:read",
  "analytics:read",
  "audit:read",
  "approval:read",
  "approval:decide",
  "approval:policy",
  "approval:delegate",
  "flag:create",
  "flag:update",
  "flag:archive",
] as const;

export type OrganizationPermission =
  (typeof ORGANIZATION_PERMISSIONS)[number];

export const ORGANIZATION_ROLES = ["owner", "admin", "member"] as const;
export type OrganizationRole = (typeof ORGANIZATION_ROLES)[number];

const rolePermissions: Readonly<
  Record<OrganizationRole, readonly OrganizationPermission[]>
> = {
  owner: ORGANIZATION_PERMISSIONS,
  admin: ORGANIZATION_PERMISSIONS.filter(
    (permission) => permission !== "organization:delete" && permission !== "approval:policy",
  ),
  member: [
    "organization:read",
    "project:read",
    "environment:read",
    "flag:read",
    "analytics:read",
  ],
};

const identifierSchema = z.string().trim().min(1).max(255);

function isOrganizationRole(value: string): value is OrganizationRole {
  return (ORGANIZATION_ROLES as readonly string[]).includes(value);
}

/**
 * Better Auth 1.7.25 stores one or more roles as a comma-separated string.
 * This follows its pinned parseRoleList semantics: split, trim, drop empty
 * entries. Unknown roles are ignored and therefore never grant permissions.
 */
export function parseOrganizationRoles(value: string): OrganizationRole[] {
  if (typeof value !== "string") return [];
  return [
    ...new Set(
      value
        .split(",")
        .map((role) => role.trim())
        .filter(Boolean)
        .filter(isOrganizationRole),
    ),
  ];
}

export function permissionsForOrganizationRoles(
  value: string,
): OrganizationPermission[] {
  const granted = new Set<OrganizationPermission>();
  for (const role of parseOrganizationRoles(value)) {
    for (const permission of rolePermissions[role]) granted.add(permission);
  }
  return ORGANIZATION_PERMISSIONS.filter((permission) =>
    granted.has(permission),
  );
}

export interface OrganizationMembershipContext {
  readonly subject: string;
  readonly organizationId: string;
  readonly roles: readonly OrganizationRole[];
  readonly permissions: readonly OrganizationPermission[];
}

@Injectable()
export class MembershipAuthorizationService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The verified JWT subject and requested organization are both required.
   * The organization ID selects the membership being checked; it is not
   * evidence of membership. No session activeOrganizationId is consulted.
   */
  async requirePermission(
    principal: ApplicationPrincipal,
    organizationId: string,
    permission: OrganizationPermission,
  ): Promise<OrganizationMembershipContext> {
    const subjectResult = identifierSchema.safeParse(principal?.subject);
    const organizationResult = identifierSchema.safeParse(organizationId);
    if (!subjectResult.success) {
      throw new UnauthorizedException("A verified user identity is required.");
    }
    if (!organizationResult.success) {
      throw new BadRequestException("Organization ID is invalid.");
    }
    if (!(ORGANIZATION_PERMISSIONS as readonly string[]).includes(permission)) {
      throw new ForbiddenException(
        "The requested organization permission is not supported.",
      );
    }

    const subject = subjectResult.data;
    const trustedOrganizationId = organizationResult.data;

    // Static SQL with bound parameters. Better Auth owns auth.member; Prisma
    // reads it without introducing a duplicate membership table.
    const membershipRows = await this.prisma.$queryRawUnsafe<
      Array<{ role: string }>
    >(
      'SELECT "role" FROM auth."member" WHERE "userId" = $1 AND "organizationId" = $2 LIMIT 1',
      subject,
      trustedOrganizationId,
    );

    const storedRole = membershipRows[0]?.role;
    if (typeof storedRole !== "string") {
      throw new ForbiddenException(
        "You are not a member of this organization.",
      );
    }

    const roles = parseOrganizationRoles(storedRole);
    const permissions = permissionsForOrganizationRoles(storedRole);
    if (!permissions.includes(permission)) {
      throw new ForbiddenException(
        "You do not have permission to perform this organization action.",
      );
    }

    return {
      subject,
      organizationId: trustedOrganizationId,
      roles,
      permissions,
    };
  }
}
