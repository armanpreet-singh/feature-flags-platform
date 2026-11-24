import { BadRequestException, Injectable } from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";
import { z } from "zod";

import { MembershipAuthorizationService } from "../organizations/membership-authorization.service.js";
import { PrismaService } from "../prisma/prisma.service.js";

const auditEventIdSchema = z.string().uuid();
const projectIdSchema = z.string().uuid();
const environmentIdSchema = z.string().uuid();
const utcTimestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/u;
const utcTimestampSchema = z.string().regex(utcTimestampPattern, "Use a UTC ISO-8601 timestamp ending in Z.");
const actorTypeSchema = z.enum(["user", "service"]);
const actionSchema = z.string().min(1).max(96).regex(/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u);
const resourceTypeSchema = z.string().min(1).max(64).regex(/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/u);

const auditEventsQuerySchema = z.object({
  projectId: projectIdSchema.optional(),
  environmentId: environmentIdSchema.optional(),
  actorType: actorTypeSchema.optional(),
  actorId: z.string().trim().min(1).max(255).optional(),
  action: actionSchema.optional(),
  resourceType: resourceTypeSchema.optional(),
  resourceId: z.string().trim().min(1).max(255).optional(),
  requestId: z.string().trim().min(1).max(128).optional(),
  from: utcTimestampSchema.optional(),
  to: utcTimestampSchema.optional(),
  cursor: auditEventIdSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();

const AUDIT_EVENTS_PAGE_MAX = 100;

function parseUtcTimestamp(value: string): Date {
  const match = /^(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2}):(\\d{2})(?:\\.(\\d{1,3}))?Z$/u.exec(value);
  if (!match) {
    throw new BadRequestException("Audit event time filter is invalid.");
  }
  const [, year, month, day, hour, minute, second, fraction] = match;
  const date = new Date(value);
  const expectedMilliseconds = Number((fraction ?? "").padEnd(3, "0") || "0");
  if (
    !Number.isFinite(date.getTime()) ||
    date.getUTCFullYear() !== Number(year) ||
    date.getUTCMonth() + 1 !== Number(month) ||
    date.getUTCDate() !== Number(day) ||
    date.getUTCHours() !== Number(hour) ||
    date.getUTCMinutes() !== Number(minute) ||
    date.getUTCSeconds() !== Number(second) ||
    date.getUTCMilliseconds() !== expectedMilliseconds
  ) {
    throw new BadRequestException("Audit event time filter is invalid.");
  }
  return date;
}

@Injectable()
export class AuditEventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly membershipAuthorization: MembershipAuthorizationService,
  ) {}

  async list(
    principal: ApplicationPrincipal,
    organizationId: string,
    input: unknown,
  ) {
    // Repeat authorization in the service so direct callers cannot bypass the route guard.
    const membership = await this.membershipAuthorization.requirePermission(
      principal,
      organizationId,
      "audit:read",
    );
    const parsed = auditEventsQuerySchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException("Audit events query is invalid.");
    }

    const from = parsed.data.from === undefined
      ? undefined
      : parseUtcTimestamp(parsed.data.from);
    const to = parsed.data.to === undefined
      ? undefined
      : parseUtcTimestamp(parsed.data.to);
    if (from && to && from.getTime() >= to.getTime()) {
      throw new BadRequestException("Audit event time range is invalid.");
    }

    const where = {
      organizationId: membership.organizationId,
      ...(parsed.data.projectId === undefined ? {} : { projectId: parsed.data.projectId }),
      ...(parsed.data.environmentId === undefined ? {} : { environmentId: parsed.data.environmentId }),
      ...(parsed.data.actorType === undefined ? {} : { actorType: parsed.data.actorType }),
      ...(parsed.data.actorId === undefined ? {} : { actorId: parsed.data.actorId }),
      ...(parsed.data.action === undefined ? {} : { action: parsed.data.action }),
      ...(parsed.data.resourceType === undefined ? {} : { resourceType: parsed.data.resourceType }),
      ...(parsed.data.resourceId === undefined ? {} : { resourceId: parsed.data.resourceId }),
      ...(parsed.data.requestId === undefined ? {} : { requestId: parsed.data.requestId }),
      ...(from || to
        ? { occurredAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } }
        : {}),
    };

    // A cursor is valid only when it belongs to this tenant and the same filter set.
    // This prevents cross-tenant cursor probing and avoids skipping across filtered pages.
    if (parsed.data.cursor !== undefined) {
      const cursorEvent = await this.prisma.auditEvent.findFirst({
        where: { ...where, id: parsed.data.cursor },
        select: { id: true },
      });
      if (!cursorEvent) {
        throw new BadRequestException("Audit events cursor is invalid for this query.");
      }
    }

    const rows = await this.prisma.auditEvent.findMany({
      where,
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      take: Math.min(parsed.data.limit, AUDIT_EVENTS_PAGE_MAX) + 1,
      ...(parsed.data.cursor === undefined
        ? {}
        : { cursor: { id: parsed.data.cursor }, skip: 1 }),
      select: {
        id: true,
        projectId: true,
        environmentId: true,
        actorType: true,
        actorId: true,
        action: true,
        resourceType: true,
        resourceId: true,
        requestId: true,
        occurredAt: true,
        beforeState: true,
        afterState: true,
        metadata: true,
      },
    });

    const hasMore = rows.length > parsed.data.limit;
    const pageRows = hasMore ? rows.slice(0, parsed.data.limit) : rows;
    const events = pageRows.map((event) => ({
      ...event,
      occurredAt: event.occurredAt.toISOString(),
    }));

    return {
      events,
      page: {
        limit: parsed.data.limit,
        hasMore,
        nextCursor: hasMore ? pageRows[pageRows.length - 1]?.id ?? null : null,
      },
    };
  }
}
