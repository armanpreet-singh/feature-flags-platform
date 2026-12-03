import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";
import { Prisma } from "../generated/prisma/client.js";
import { z } from "zod";

import { MembershipAuthorizationService } from "../organizations/membership-authorization.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { assessExperimentAnalysisReadiness } from "./experiment-analysis-readiness.js";
import { buildBayesianExperimentAnalysis } from "./experiment-bayesian-analysis.js";

import { ANALYTICS_MAX_ROLLUP_DAYS } from "./analytics-aggregation.service.js";
import { analyticsReadCache } from "./analytics-read-cache.js";

const UTC_DAY_MS = 24 * 60 * 60 * 1000;
// Better Auth organization IDs are opaque text identifiers, not product UUIDs.
const organizationIdSchema = z.string().trim().min(1).max(255);
const projectIdSchema = z.string().uuid();
const environmentIdSchema = z.string().uuid();
const experimentIdSchema = z.string().uuid();
const conversionKeySchema = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
const reportQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
  conversionKey: conversionKeySchema,
}).strict();

interface ExperimentMetricRow {
  variantId: string | null;
  exposureCount: string;
  exposedSubjectCount: string;
  conversionCount: string;
  convertedSubjectCount: string;
  isTotal: number;
}

interface ExperimentMetrics {
  exposureCount: string;
  exposedSubjectCount: string;
  conversionCount: string;
  convertedSubjectCount: string;
  conversionRatePercent: string | null;
}

function parseUtcDay(value: string): Date {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new BadRequestException("Experiment report date range is invalid.");
  }
  return parsed;
}

function serializeMetrics(row: Pick<
  ExperimentMetricRow,
  "exposureCount" | "exposedSubjectCount" | "conversionCount" | "convertedSubjectCount"
>): ExperimentMetrics {
  const exposedSubjects = BigInt(row.exposedSubjectCount);
  const convertedSubjects = BigInt(row.convertedSubjectCount);
  let conversionRatePercent: string | null = null;
  if (exposedSubjects > 0n) {
    // Keep the ratio in integer arithmetic and round to two percentage decimals.
    const hundredths = (convertedSubjects * 10_000n + exposedSubjects / 2n) / exposedSubjects;
    conversionRatePercent = `${hundredths / 100n}.${(hundredths % 100n).toString().padStart(2, "0")}`;
  }

  return {
    exposureCount: row.exposureCount,
    exposedSubjectCount: row.exposedSubjectCount,
    conversionCount: row.conversionCount,
    convertedSubjectCount: row.convertedSubjectCount,
    conversionRatePercent,
  };
}

const ZERO_METRICS: ExperimentMetricRow = {
  variantId: null,
  exposureCount: "0",
  exposedSubjectCount: "0",
  conversionCount: "0",
  convertedSubjectCount: "0",
  isTotal: 0,
};

@Injectable()
export class ExperimentReportingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly membershipAuthorization: MembershipAuthorizationService,
  ) {}

  async getReport(
    principal: ApplicationPrincipal,
    organizationId: string,
    projectId: string,
    environmentId: string,
    experimentId: string,
    input: unknown,
  ) {
    const scopedOrganizationId = organizationIdSchema.safeParse(organizationId);
    const parentProjectId = projectIdSchema.safeParse(projectId);
    const scopedEnvironmentId = environmentIdSchema.safeParse(environmentId);
    const scopedExperimentId = experimentIdSchema.safeParse(experimentId);
    if (
      !scopedOrganizationId.success ||
      !parentProjectId.success ||
      !scopedEnvironmentId.success ||
      !scopedExperimentId.success
    ) {
      throw new BadRequestException("Experiment report scope is invalid.");
    }

    // Repeat authorization at the service boundary so direct callers cannot bypass route guards.
    const membership = await this.membershipAuthorization.requirePermission(
      principal,
      scopedOrganizationId.data,
      "analytics:read",
    );
    const parsed = reportQuerySchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException("Experiment report query is invalid.");
    }

    const from = parseUtcDay(parsed.data.from);
    const to = parseUtcDay(parsed.data.to);
    const duration = to.getTime() - from.getTime();
    if (duration < 0) {
      throw new BadRequestException("Experiment report date range is invalid.");
    }
    const days = duration / UTC_DAY_MS + 1;
    if (days > ANALYTICS_MAX_ROLLUP_DAYS) {
      throw new BadRequestException(
        `Experiment reports are limited to ${ANALYTICS_MAX_ROLLUP_DAYS} calendar days per request.`,
      );
    }
    const endExclusive = new Date(to.getTime() + UTC_DAY_MS);

    // Environment has no status column: archivedAt IS NULL is its active-state contract.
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

    // Experiments belong to projects, not individual environments. The report
    // environment is enforced against every canonical event in the cohort query.
    const experiment = await this.prisma.experiment.findFirst({
      where: {
        id: scopedExperimentId.data,
        projectId: parentProjectId.data,
      },
      select: {
        id: true,
        key: true,
        name: true,
        status: true,
        flag: { select: { key: true } },
        variants: {
          select: {
            id: true,
            key: true,
            name: true,
            isControl: true,
            allocationWeight: true,
          },
          orderBy: { key: "asc" },
        },
      },
    });
    if (!experiment) {
      throw new NotFoundException("Experiment not found.");
    }

    const cacheKey = JSON.stringify([
      "experiment-report:v1",
      membership.organizationId,
      parentProjectId.data,
      environment.id,
      experiment.id,
      experiment.key,
      experiment.name,
      experiment.status,
      experiment.flag.key,
      experiment.variants.map((variant) => [
        variant.id,
        variant.key,
        variant.name,
        variant.isControl,
        variant.allocationWeight,
      ]),
      parsed.data.from,
      parsed.data.to,
      parsed.data.conversionKey,
    ]);
    return analyticsReadCache.getOrLoad(cacheKey, async () => {
      // Attribute conversions only to exposures in the selected cohort and date range.
      // This keeps the numerator a subset of the exposed-subject denominator.
      const metricRows = await this.prisma.$queryRaw<ExperimentMetricRow[]>(Prisma.sql`
      WITH cohort_exposures AS (
        SELECT
          exposure.environment_id,
          exposure.experiment_id,
          exposure.experiment_variant_id,
          exposure.event_id,
          exposure.subject_id
        FROM "public"."analytics_event" AS exposure
        WHERE exposure.environment_id = ${environment.id}::uuid
          AND exposure.experiment_id = ${experiment.id}::uuid
          AND exposure.event_type = 'experiment.exposed'
          AND exposure.occurred_at >= ${from}
          AND exposure.occurred_at < ${endExclusive}
      ),
      attributed AS (
        SELECT
          exposure.experiment_variant_id,
          exposure.event_id AS exposure_event_id,
          exposure.subject_id AS exposed_subject_id,
          conversion.event_id AS conversion_event_id,
          conversion.subject_id AS converted_subject_id
        FROM cohort_exposures AS exposure
        LEFT JOIN "public"."analytics_event" AS conversion
          ON conversion.environment_id = exposure.environment_id
          AND conversion.experiment_id = exposure.experiment_id
          AND conversion.experiment_variant_id = exposure.experiment_variant_id
          AND conversion.source_exposure_event_id = exposure.event_id
          AND conversion.subject_id = exposure.subject_id
          AND conversion.event_type = 'experiment.converted'
          AND conversion.conversion_key = ${parsed.data.conversionKey}
          AND conversion.occurred_at >= ${from}
          AND conversion.occurred_at < ${endExclusive}
      )
      SELECT
        experiment_variant_id AS "variantId",
        COUNT(DISTINCT exposure_event_id)::text AS "exposureCount",
        COUNT(DISTINCT exposed_subject_id)::text AS "exposedSubjectCount",
        COUNT(DISTINCT conversion_event_id)::text AS "conversionCount",
        COUNT(DISTINCT converted_subject_id)::text AS "convertedSubjectCount",
        GROUPING(experiment_variant_id)::integer AS "isTotal"
      FROM attributed
      GROUP BY GROUPING SETS ((experiment_variant_id), ())
    `);

    const crossVariantRows = await this.prisma.$queryRaw<
      Array<{ crossVariantSubjectCount: string }>
    >(Prisma.sql`
      SELECT COUNT(*)::text AS "crossVariantSubjectCount"
      FROM (
        SELECT subject_id
        FROM "public"."analytics_event"
        WHERE environment_id = ${environment.id}::uuid
          AND experiment_id = ${experiment.id}::uuid
          AND event_type = 'experiment.exposed'
          AND occurred_at >= ${from}
          AND occurred_at < ${endExclusive}
          AND subject_id IS NOT NULL
        GROUP BY subject_id
        HAVING COUNT(DISTINCT experiment_variant_id) > 1
      ) AS multi_variant_subjects
    `);
    const analysis = assessExperimentAnalysisReadiness(
      crossVariantRows[0]?.crossVariantSubjectCount ?? "0",
    );

    const byVariant = new Map<string, ExperimentMetricRow>(
      metricRows
        .filter((row) => row.isTotal === 0 && row.variantId !== null)
        .map((row) => [row.variantId as string, row] as const),
    );
    const totalsRow = metricRows.find((row) => row.isTotal === 1) ?? ZERO_METRICS;
    const variants = experiment.variants.map((variant) => ({
      variantId: variant.id,
      variantKey: variant.key,
      variantName: variant.name,
      isControl: variant.isControl,
      allocationWeightBasisPoints: variant.allocationWeight,
      ...serializeMetrics(byVariant.get(variant.id) ?? ZERO_METRICS),
    }));
    const bayesianAnalysis = buildBayesianExperimentAnalysis(
      variants.map((variant) => ({
        variantId: variant.variantId,
        variantKey: variant.variantKey,
        isControl: variant.isControl,
        exposedSubjectCount: variant.exposedSubjectCount,
        convertedSubjectCount: variant.convertedSubjectCount,
      })),
    );

    return {
      environmentId: environment.id,
      experiment: {
        id: experiment.id,
        key: experiment.key,
        name: experiment.name,
        status: experiment.status,
        flagKey: experiment.flag.key,
      },
      from: parsed.data.from,
      to: parsed.data.to,
      conversionKey: parsed.data.conversionKey,
        analysis,
        bayesianAnalysis,
        totals: serializeMetrics(totalsRow),
        variants,
      };
    });
  }
}
