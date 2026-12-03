import { createHmac } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  EXPERIMENT_ANALYTICS_EVENT_TYPE,
  FEATURE_FLAG_ANALYTICS_EVENT_TYPE,
  parseFeatureFlagAnalyticsEvent,
  type FeatureFlagAnalyticsEvent,
} from "@feature-flags/contracts/analytics";
import type { Prisma } from "../generated/prisma/client.js";

import { loadEnvironment } from "../config/environment.js";
import { assignExperimentVariant } from "../experiments/experiment-assignment.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { invalidateExperimentReportCacheForEnvironment } from "./analytics-read-cache.js";

export const ANALYTICS_INGESTION_MAX_BATCH_SIZE = 100;
const EVENT_FIELDS = new Set([
  "schemaVersion",
  "eventId",
  "occurredAt",
  "flagKey",
  "type",
  "value",
  "reason",
  "evaluationEventId",
  "experimentId",
  "variantKey",
  "conversionKey",
  "exposureEventId",
  "subjectKey",
]);

interface NormalizedInputEvent {
  readonly event: FeatureFlagAnalyticsEvent;
  /** Transient only: used to verify EXP-002 assignment and never persisted. */
  readonly subjectKey: string | null;
  readonly sourceEvaluationEventId: string | null;
  readonly sourceExposureEventId: string | null;
  readonly experimentId: string | null;
  experimentVariantId: string | null;
  readonly conversionKey: string | null;
}

interface EvaluationReference {
  readonly flagKey: string;
  readonly subjectId: string | null;
  readonly value: boolean | null;
  readonly occurredAt: Date;
}

interface ExposureReference {
  readonly flagKey: string;
  readonly subjectId: string | null;
  readonly experimentId: string | null;
  readonly experimentVariantId: string | null;
  readonly occurredAt: Date;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableJson(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
    .join(",")}}`;
}

function parseSubjectKey(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 256 ||
    value.trim() !== value ||
    /[\u0000-\u001f\u007f]/u.test(value)
  ) {
    return null;
  }
  return value;
}

function hashSubject(environmentId: string, subjectKey: string, secret: string): string {
  return createHmac("sha256", secret)
    .update("feature-flags:analytics-subject:v1\0", "utf8")
    .update(environmentId, "utf8")
    .update("\0", "utf8")
    .update(subjectKey, "utf8")
    .digest("hex");
}

function isEvaluationEvent(
  event: FeatureFlagAnalyticsEvent,
): event is Extract<
  FeatureFlagAnalyticsEvent,
  { type: typeof FEATURE_FLAG_ANALYTICS_EVENT_TYPE.EVALUATED }
> {
  return event.type === FEATURE_FLAG_ANALYTICS_EVENT_TYPE.EVALUATED;
}

function isExperimentExposure(
  event: FeatureFlagAnalyticsEvent,
): event is Extract<
  FeatureFlagAnalyticsEvent,
  { type: typeof EXPERIMENT_ANALYTICS_EVENT_TYPE.EXPOSED }
> {
  return event.type === EXPERIMENT_ANALYTICS_EVENT_TYPE.EXPOSED;
}

function getEvaluationReference(event: FeatureFlagAnalyticsEvent): string | null {
  if (
    event.type === FEATURE_FLAG_ANALYTICS_EVENT_TYPE.EXPOSED ||
    event.type === EXPERIMENT_ANALYTICS_EVENT_TYPE.EXPOSED
  ) {
    return event.evaluationEventId;
  }
  return null;
}

function getExperimentDetails(event: FeatureFlagAnalyticsEvent): {
  experimentId: string | null;
  sourceExposureEventId: string | null;
  conversionKey: string | null;
} {
  if (
    event.type === EXPERIMENT_ANALYTICS_EVENT_TYPE.EXPOSED ||
    event.type === EXPERIMENT_ANALYTICS_EVENT_TYPE.CONVERTED
  ) {
    return {
      experimentId: event.experimentId,
      sourceExposureEventId:
        event.type === EXPERIMENT_ANALYTICS_EVENT_TYPE.CONVERTED
          ? event.exposureEventId
          : null,
      conversionKey:
        event.type === EXPERIMENT_ANALYTICS_EVENT_TYPE.CONVERTED
          ? event.conversionKey
          : null,
    };
  }
  return {
    experimentId: null,
    sourceExposureEventId: null,
    conversionKey: null,
  };
}

@Injectable()
export class AnalyticsIngestionService {
  constructor(private readonly prisma: PrismaService) {}

  async ingest(environmentId: string, input: unknown): Promise<{
    accepted: number;
    duplicates: number;
  }> {
    if (
      !isPlainRecord(input) ||
      Object.keys(input).length !== 1 ||
      !Object.hasOwn(input, "events") ||
      !Array.isArray(input.events) ||
      input.events.length === 0 ||
      input.events.length > ANALYTICS_INGESTION_MAX_BATCH_SIZE
    ) {
      throw new BadRequestException("Analytics event batch is invalid.");
    }

    const secret = loadEnvironment().analyticsSubjectHmacSecret;
    const events: NormalizedInputEvent[] = input.events.map((raw) => {
      if (!isPlainRecord(raw)) {
        throw new BadRequestException("Analytics event batch is invalid.");
      }
      const keys = Object.keys(raw);
      if (
        keys.some((key) => !EVENT_FIELDS.has(key)) ||
        Object.getOwnPropertySymbols(raw).length > 0 ||
        !Object.hasOwn(raw, "schemaVersion") ||
        !Object.hasOwn(raw, "eventId") ||
        !Object.hasOwn(raw, "occurredAt") ||
        !Object.hasOwn(raw, "flagKey") ||
        !Object.hasOwn(raw, "type")
      ) {
        throw new BadRequestException("Analytics event batch is invalid.");
      }

      let subjectKey: string | null = null;
      let subjectId: string | undefined;
      if (Object.hasOwn(raw, "subjectKey")) {
        const parsedSubjectKey = parseSubjectKey(raw.subjectKey);
        if (!parsedSubjectKey) {
          throw new BadRequestException("Analytics event subject is invalid.");
        }
        subjectKey = parsedSubjectKey;
        if (!secret) {
          throw new ServiceUnavailableException(
            "Subject-level analytics attribution is not configured.",
          );
        }
        subjectId = hashSubject(environmentId, parsedSubjectKey, secret);
      }

      const { subjectKey: _subjectKey, ...canonicalInput } = raw;
      void _subjectKey;
      if (Object.hasOwn(raw, "subjectId")) {
        throw new BadRequestException("Analytics event batch is invalid.");
      }
      const parsed = parseFeatureFlagAnalyticsEvent({
        ...canonicalInput,
        ...(subjectId === undefined ? {} : { subjectId }),
      });
      if (!parsed) {
        throw new BadRequestException("Analytics event batch is invalid.");
      }

      const experimentDetails = getExperimentDetails(parsed);
      return {
        event: parsed,
        subjectKey,
        sourceEvaluationEventId: getEvaluationReference(parsed),
        sourceExposureEventId: experimentDetails.sourceExposureEventId,
        experimentId: experimentDetails.experimentId,
        experimentVariantId: null,
        conversionKey: experimentDetails.conversionKey,
      };
    });

    const deduplicated = new Map<string, NormalizedInputEvent>();
    for (const candidate of events) {
      const existing = deduplicated.get(candidate.event.eventId);
      if (
        existing &&
        stableJson(existing.event) !== stableJson(candidate.event)
      ) {
        throw new ConflictException("An analytics event ID was reused with different content.");
      }
      if (!existing) deduplicated.set(candidate.event.eventId, candidate);
    }

    const uniqueEvents = [...deduplicated.values()];

    const result = await this.prisma.$transaction(async (transaction) => {
      const experimentEvents = uniqueEvents.filter(
        (item) => item.experimentId !== null,
      );
      if (experimentEvents.length > 0) {
        const environment = await transaction.environment.findFirst({
          where: {
            id: environmentId,
            archivedAt: null,
            project: { is: { archivedAt: null } },
          },
          select: { projectId: true },
        });
        if (!environment) {
          throw new BadRequestException("Experiment analytics scope is invalid.");
        }

        const experimentIds = [
          ...new Set(
            experimentEvents
              .map((item) => item.experimentId)
              .filter((id): id is string => id !== null),
          ),
        ];
        const experiments = await transaction.experiment.findMany({
          where: {
            id: { in: experimentIds },
            projectId: environment.projectId,
          },
          select: {
            id: true,
            status: true,
            flag: { select: { key: true, archivedAt: true } },
            variants: {
              select: {
                id: true,
                key: true,
                allocationWeight: true,
                isControl: true,
              },
            },
          },
        });
        const experimentsById = new Map(experiments.map((item) => [item.id, item]));

        for (const item of experimentEvents) {
          const event = item.event;
          if (
            event.type !== EXPERIMENT_ANALYTICS_EVENT_TYPE.EXPOSED &&
            event.type !== EXPERIMENT_ANALYTICS_EVENT_TYPE.CONVERTED
          ) {
            throw new BadRequestException("Experiment analytics event is invalid.");
          }
          const experiment = item.experimentId
            ? experimentsById.get(item.experimentId)
            : undefined;
          if (
            !experiment ||
            experiment.flag.archivedAt !== null ||
            experiment.flag.key !== event.flagKey
          ) {
            throw new BadRequestException(
              "Experiment analytics event must reference an experiment for the same active flag and environment.",
            );
          }

          const variant = experiment.variants.find(
            (candidate) => candidate.key === event.variantKey,
          );
          if (!variant) {
            throw new BadRequestException("Experiment analytics variant is invalid.");
          }

          if (event.type === EXPERIMENT_ANALYTICS_EVENT_TYPE.EXPOSED) {
            if (
              experiment.status !== "running" ||
              variant.allocationWeight <= 0 ||
              !item.subjectKey
            ) {
              throw new BadRequestException(
                "Experiment exposure requires a running experiment, allocated variant and subject identity.",
              );
            }

            let assignment: ReturnType<typeof assignExperimentVariant>;
            try {
              assignment = assignExperimentVariant(
                experiment.id,
                item.subjectKey,
                experiment.variants,
              );
            } catch {
              throw new BadRequestException(
                "Experiment allocation is not complete or assignable.",
              );
            }
            if (assignment.variantKey !== event.variantKey) {
              throw new BadRequestException(
                "Experiment exposure variant does not match the subject's deterministic assignment.",
              );
            }
          } else if (
            !["running", "paused", "completed"].includes(experiment.status) ||
            !item.subjectKey
          ) {
            throw new BadRequestException(
              "Experiment conversion must reference a running, paused or completed experiment and a subject identity.",
            );
          }

          item.experimentVariantId = variant.id;
        }
      }

      const evaluationReferences = uniqueEvents
        .map((item) => item.sourceEvaluationEventId)
        .filter((id): id is string => id !== null);
      if (evaluationReferences.length > 0) {
        const candidateEvaluations = new Map<string, EvaluationReference>();
        for (const item of uniqueEvents) {
          if (isEvaluationEvent(item.event)) {
            candidateEvaluations.set(item.event.eventId, {
              flagKey: item.event.flagKey,
              subjectId: item.event.subjectId ?? null,
              value: item.event.value,
              occurredAt: new Date(item.event.occurredAt),
            });
          }
        }
        const externalIds = [
          ...new Set(
            evaluationReferences.filter((id) => !candidateEvaluations.has(id)),
          ),
        ];
        const storedEvaluations = externalIds.length
          ? await transaction.analyticsEvent.findMany({
              where: {
                environmentId,
                eventId: { in: externalIds },
                eventType: FEATURE_FLAG_ANALYTICS_EVENT_TYPE.EVALUATED,
              },
              select: {
                eventId: true,
                flagKey: true,
                subjectId: true,
                occurredAt: true,
                payload: true,
              },
            })
          : [];
        const storedById = new Map<string, EvaluationReference>();
        for (const item of storedEvaluations) {
          const payload = isPlainRecord(item.payload) ? item.payload : {};
          storedById.set(item.eventId, {
            flagKey: item.flagKey,
            subjectId: item.subjectId,
            value: typeof payload.value === "boolean" ? payload.value : null,
            occurredAt: item.occurredAt,
          });
        }

        for (const item of uniqueEvents) {
          if (item.sourceEvaluationEventId === null) continue;
          const event = item.event;
          if (
            event.type !== FEATURE_FLAG_ANALYTICS_EVENT_TYPE.EXPOSED &&
            event.type !== EXPERIMENT_ANALYTICS_EVENT_TYPE.EXPOSED
          ) {
            throw new BadRequestException("Analytics evaluation reference is invalid.");
          }
          const source =
            candidateEvaluations.get(item.sourceEvaluationEventId) ??
            storedById.get(item.sourceEvaluationEventId);
          if (
            !source ||
            source.flagKey !== event.flagKey ||
            source.subjectId !== (event.subjectId ?? null) ||
            (event.type === EXPERIMENT_ANALYTICS_EVENT_TYPE.EXPOSED &&
              (source.value !== true ||
                source.occurredAt.getTime() > Date.parse(event.occurredAt)))
          ) {
            throw new BadRequestException(
              "Analytics exposure must reference a successful evaluation for the same flag and subject in this environment.",
            );
          }
        }
      }

      const conversionReferences = uniqueEvents
        .map((item) => item.sourceExposureEventId)
        .filter((id): id is string => id !== null);
      if (conversionReferences.length > 0) {
        const candidateExposures = new Map<string, ExposureReference>();
        for (const item of uniqueEvents) {
          if (!isExperimentExposure(item.event)) continue;
          candidateExposures.set(item.event.eventId, {
            flagKey: item.event.flagKey,
            subjectId: item.event.subjectId,
            experimentId: item.experimentId,
            experimentVariantId: item.experimentVariantId,
            occurredAt: new Date(item.event.occurredAt),
          });
        }
        const externalIds = [
          ...new Set(
            conversionReferences.filter((id) => !candidateExposures.has(id)),
          ),
        ];
        const storedExposures = externalIds.length
          ? await transaction.analyticsEvent.findMany({
              where: {
                environmentId,
                eventId: { in: externalIds },
                eventType: EXPERIMENT_ANALYTICS_EVENT_TYPE.EXPOSED,
              },
              select: {
                eventId: true,
                flagKey: true,
                subjectId: true,
                experimentId: true,
                experimentVariantId: true,
                occurredAt: true,
              },
            })
          : [];
        const storedById = new Map<string, ExposureReference>();
        for (const item of storedExposures) {
          storedById.set(item.eventId, {
            flagKey: item.flagKey,
            subjectId: item.subjectId,
            experimentId: item.experimentId,
            experimentVariantId: item.experimentVariantId,
            occurredAt: item.occurredAt,
          });
        }

        for (const item of uniqueEvents) {
          if (item.sourceExposureEventId === null) continue;
          if (item.event.type !== EXPERIMENT_ANALYTICS_EVENT_TYPE.CONVERTED) {
            throw new BadRequestException("Analytics conversion reference is invalid.");
          }
          const source =
            candidateExposures.get(item.sourceExposureEventId) ??
            storedById.get(item.sourceExposureEventId);
          if (
            !source ||
            source.flagKey !== item.event.flagKey ||
            source.experimentId !== item.event.experimentId ||
            source.experimentVariantId !== item.experimentVariantId ||
            source.subjectId !== item.event.subjectId ||
            source.occurredAt.getTime() >= Date.parse(item.event.occurredAt)
          ) {
            throw new BadRequestException(
              "Experiment conversion must reference an earlier exposure for the same experiment, variant and subject in this environment.",
            );
          }
        }
      }

      const inserted = await transaction.analyticsEvent.createMany({
        data: uniqueEvents.map((item) => ({
          environmentId,
          eventId: item.event.eventId,
          schemaVersion: item.event.schemaVersion,
          eventType: item.event.type,
          flagKey: item.event.flagKey,
          occurredAt: new Date(item.event.occurredAt),
          subjectId: item.event.subjectId ?? null,
          sourceEvaluationEventId: item.sourceEvaluationEventId,
          experimentId: item.experimentId,
          experimentVariantId: item.experimentVariantId,
          sourceExposureEventId: item.sourceExposureEventId,
          conversionKey: item.conversionKey,
          payload: JSON.parse(stableJson(item.event)) as Prisma.InputJsonValue,
        })),
        skipDuplicates: true,
      });

      const stored = await transaction.analyticsEvent.findMany({
        where: {
          environmentId,
          eventId: { in: uniqueEvents.map((item) => item.event.eventId) },
        },
        select: {
          eventId: true,
          schemaVersion: true,
          eventType: true,
          flagKey: true,
          occurredAt: true,
          subjectId: true,
          sourceEvaluationEventId: true,
          experimentId: true,
          experimentVariantId: true,
          sourceExposureEventId: true,
          conversionKey: true,
          payload: true,
        },
      });
      const storedById = new Map<string, (typeof stored)[number]>();
      for (const item of stored) storedById.set(item.eventId, item);

      for (const item of uniqueEvents) {
        const row = storedById.get(item.event.eventId);
        if (
          !row ||
          row.schemaVersion !== item.event.schemaVersion ||
          row.eventType !== item.event.type ||
          row.flagKey !== item.event.flagKey ||
          row.occurredAt.toISOString() !== item.event.occurredAt ||
          (row.subjectId ?? undefined) !== item.event.subjectId ||
          (row.sourceEvaluationEventId ?? null) !== item.sourceEvaluationEventId ||
          (row.experimentId ?? null) !== item.experimentId ||
          (row.experimentVariantId ?? null) !== item.experimentVariantId ||
          (row.sourceExposureEventId ?? null) !== item.sourceExposureEventId ||
          (row.conversionKey ?? null) !== item.conversionKey ||
          stableJson(row.payload) !== stableJson(item.event)
        ) {
          throw new ConflictException(
            "An analytics event ID was already accepted with different content.",
          );
        }
      }

      return {
        accepted: inserted.count,
        duplicates: events.length - inserted.count,
      };
    });

    // The reports are event-backed. Invalidate only after the transaction commits.
    if (result.accepted > 0) {
      invalidateExperimentReportCacheForEnvironment(environmentId);
    }
    return result;
  }
}
