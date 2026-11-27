import { BadRequestException, Injectable } from "@nestjs/common";
import { Prisma } from "../generated/prisma/client.js";

import { PrismaService } from "../prisma/prisma.service.js";

export const ANALYTICS_MAX_ROLLUP_DAYS = 31;
const UTC_DAY_MS = 24 * 60 * 60 * 1000;

function isUtcMidnight(value: Date): boolean {
  return (
    value.getUTCHours() === 0 &&
    value.getUTCMinutes() === 0 &&
    value.getUTCSeconds() === 0 &&
    value.getUTCMilliseconds() === 0
  );
}

@Injectable()
export class AnalyticsAggregationService {
  constructor(private readonly prisma: PrismaService) {}

  async rebuildDailyRollups(
    startInclusive: Date,
    endExclusive: Date,
  ): Promise<{
    startInclusive: string;
    endExclusive: string;
    days: number;
    rowsRebuilt: number;
  }> {
    if (
      !(startInclusive instanceof Date) ||
      !(endExclusive instanceof Date) ||
      !Number.isFinite(startInclusive.getTime()) ||
      !Number.isFinite(endExclusive.getTime())
    ) {
      throw new BadRequestException("Analytics aggregation boundaries must be valid dates.");
    }

    if (!isUtcMidnight(startInclusive) || !isUtcMidnight(endExclusive)) {
      throw new BadRequestException("Analytics aggregation boundaries must align to UTC midnight.");
    }

    const duration = endExclusive.getTime() - startInclusive.getTime();
    const days = duration / UTC_DAY_MS;
    if (days <= 0 || !Number.isInteger(days)) {
      throw new BadRequestException("Analytics aggregation requires a positive whole-day range.");
    }
    if (days > ANALYTICS_MAX_ROLLUP_DAYS) {
      throw new BadRequestException(
        `Analytics aggregation is limited to ${ANALYTICS_MAX_ROLLUP_DAYS} days per run.`,
      );
    }

    const rowsRebuilt = await this.prisma.$transaction(async (transaction) => {
      // Serialize rebuild commands across API instances; the lock is released with this transaction.
      await transaction.$queryRaw(
        Prisma.sql`SELECT pg_advisory_xact_lock(1263097907, 4) IS NULL AS "lock_result"`,
      );

      // Delete + insert in one transaction makes a retry a deterministic replacement, not an increment.
      await transaction.analyticsDailyRollup.deleteMany({
        where: {
          bucketDate: {
            gte: startInclusive,
            lt: endExclusive,
          },
        },
      });

      // Only evaluated/exposed events contribute counters; align this predicate with the partial time index.
      return transaction.$executeRaw(Prisma.sql`
        INSERT INTO "public"."analytics_daily_rollup" (
          "environment_id",
          "flag_key",
          "bucket_date",
          "evaluation_count",
          "enabled_evaluation_count",
          "disabled_evaluation_count",
          "exposure_count",
          "computed_at"
        )
        SELECT
          event."environment_id",
          event."flag_key",
          (event."occurred_at" AT TIME ZONE 'UTC')::date AS "bucket_date",
          COUNT(*) FILTER (
            WHERE event."event_type" = 'feature_flag.evaluated'
          ) AS "evaluation_count",
          COUNT(*) FILTER (
            WHERE event."event_type" = 'feature_flag.evaluated'
              AND event."payload" ->> 'value' = 'true'
          ) AS "enabled_evaluation_count",
          COUNT(*) FILTER (
            WHERE event."event_type" = 'feature_flag.evaluated'
              AND event."payload" ->> 'value' = 'false'
          ) AS "disabled_evaluation_count",
          COUNT(*) FILTER (
            WHERE event."event_type" = 'feature_flag.exposed'
          ) AS "exposure_count",
          CURRENT_TIMESTAMP
        FROM "public"."analytics_event" AS event
        WHERE event."event_type" IN ('feature_flag.evaluated', 'feature_flag.exposed')
          AND event."occurred_at" >= ${startInclusive}
          AND event."occurred_at" < ${endExclusive}
        GROUP BY
          event."environment_id",
          event."flag_key",
          (event."occurred_at" AT TIME ZONE 'UTC')::date
      `);
    });

    return {
      startInclusive: startInclusive.toISOString().slice(0, 10),
      endExclusive: endExclusive.toISOString().slice(0, 10),
      days,
      rowsRebuilt,
    };
  }
}
