import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";
import { z } from "zod";

import { MembershipAuthorizationService } from "../organizations/membership-authorization.service.js";
import { PrismaService } from "../prisma/prisma.service.js";

import { ANALYTICS_MAX_ROLLUP_DAYS } from "./analytics-aggregation.service.js";
import { analyticsReadCache } from "./analytics-read-cache.js";

const UTC_DAY_MS = 24 * 60 * 60 * 1000;
const projectIdSchema = z.string().uuid();
const environmentIdSchema = z.string().uuid();
const flagKeySchema = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
const statsQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
  flagKey: flagKeySchema.optional(),
}).strict();

interface AnalyticsCounts {
  evaluationCount: bigint;
  enabledEvaluationCount: bigint;
  disabledEvaluationCount: bigint;
  exposureCount: bigint;
}

function parseUtcDay(value: string): Date {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new BadRequestException("Analytics date range is invalid.");
  }
  return parsed;
}

function serializeCounts(counts: AnalyticsCounts) {
  return {
    evaluationCount: counts.evaluationCount.toString(),
    enabledEvaluationCount: counts.enabledEvaluationCount.toString(),
    disabledEvaluationCount: counts.disabledEvaluationCount.toString(),
    exposureCount: counts.exposureCount.toString(),
  };
}

@Injectable()
export class AnalyticsStatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly membershipAuthorization: MembershipAuthorizationService,
  ) {}

  async getDailyStats(
    principal: ApplicationPrincipal,
    organizationId: string,
    projectId: string,
    environmentId: string,
    input: unknown,
  ) {
    // Repeat authorization at the service boundary so direct callers cannot bypass route guards.
    const membership = await this.membershipAuthorization.requirePermission(
      principal,
      organizationId,
      "analytics:read",
    );
    const parentProjectId = projectIdSchema.safeParse(projectId);
    const scopedEnvironmentId = environmentIdSchema.safeParse(environmentId);
    if (!parentProjectId.success || !scopedEnvironmentId.success) {
      throw new BadRequestException("Analytics scope is invalid.");
    }

    const parsed = statsQuerySchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException("Analytics statistics query is invalid.");
    }

    const from = parseUtcDay(parsed.data.from);
    const to = parseUtcDay(parsed.data.to);
    const duration = to.getTime() - from.getTime();
    if (duration < 0) {
      throw new BadRequestException("Analytics date range is invalid.");
    }
    const days = duration / UTC_DAY_MS + 1;
    if (days > ANALYTICS_MAX_ROLLUP_DAYS) {
      throw new BadRequestException(
        `Analytics statistics are limited to ${ANALYTICS_MAX_ROLLUP_DAYS} calendar days per request.`,
      );
    }
    const endExclusive = new Date(to.getTime() + UTC_DAY_MS);

    const environment = await this.prisma.environment.findFirst({
      where: {
        id: scopedEnvironmentId.data,
        projectId: parentProjectId.data,
        archivedAt: null,
        project: {
          is: {
            id: parentProjectId.data,
            organizationId: membership.organizationId,
            archivedAt: null,
          },
        },
      },
      select: { id: true },
    });
    if (!environment) {
      throw new NotFoundException("Environment not found.");
    }

    const cacheKey = JSON.stringify([
      "daily-stats:v1",
      membership.organizationId,
      parentProjectId.data,
      environment.id,
      parsed.data.from,
      parsed.data.to,
      parsed.data.flagKey ?? null,
    ]);
    return analyticsReadCache.getOrLoad(cacheKey, async () => {
      const rows = await this.prisma.analyticsDailyRollup.findMany({
      where: {
        environmentId: environment.id,
        bucketDate: { gte: from, lt: endExclusive },
        ...(parsed.data.flagKey === undefined ? {} : { flagKey: parsed.data.flagKey }),
      },
      select: {
        flagKey: true,
        bucketDate: true,
        evaluationCount: true,
        enabledEvaluationCount: true,
        disabledEvaluationCount: true,
        exposureCount: true,
      },
      orderBy: [{ bucketDate: "asc" }, { flagKey: "asc" }],
    });

    const totals: AnalyticsCounts = {
      evaluationCount: 0n,
      enabledEvaluationCount: 0n,
      disabledEvaluationCount: 0n,
      exposureCount: 0n,
    };
    const daily = rows.map((row) => {
      totals.evaluationCount += row.evaluationCount;
      totals.enabledEvaluationCount += row.enabledEvaluationCount;
      totals.disabledEvaluationCount += row.disabledEvaluationCount;
      totals.exposureCount += row.exposureCount;
      return {
        date: row.bucketDate.toISOString().slice(0, 10),
        flagKey: row.flagKey,
        ...serializeCounts(row),
      };
    });

      return {
        environmentId: environment.id,
        from: parsed.data.from,
        to: parsed.data.to,
        totals: serializeCounts(totals),
        daily,
      };
    });
  }
}
