import { createHmac } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  FEATURE_FLAG_ANALYTICS_EVENT_TYPE,
  parseFeatureFlagAnalyticsEvent,
  type FeatureFlagAnalyticsEvent,
} from "@feature-flags/contracts/analytics";
import type { Prisma } from "../generated/prisma/client.js";

import { loadEnvironment } from "../config/environment.js";
import { PrismaService } from "../prisma/prisma.service.js";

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
  "subjectKey",
]);

interface NormalizedInputEvent {
  readonly event: FeatureFlagAnalyticsEvent;
  readonly sourceEvaluationEventId: string | null;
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

      let subjectId: string | undefined;
      if (Object.hasOwn(raw, "subjectKey")) {
        const subjectKey = parseSubjectKey(raw.subjectKey);
        if (!subjectKey) {
          throw new BadRequestException("Analytics event subject is invalid.");
        }
        if (!secret) {
          throw new ServiceUnavailableException(
            "Subject-level analytics attribution is not configured.",
          );
        }
        subjectId = hashSubject(environmentId, subjectKey, secret);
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

      return {
        event: parsed,
        sourceEvaluationEventId:
          parsed.type === FEATURE_FLAG_ANALYTICS_EVENT_TYPE.EXPOSED
            ? parsed.evaluationEventId
            : null,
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
    const exposureReferences = uniqueEvents
      .map((item) => item.sourceEvaluationEventId)
      .filter((id): id is string => id !== null);

    return this.prisma.$transaction(async (transaction) => {
      if (exposureReferences.length > 0) {
        const candidateEvaluations = new Map<string, FeatureFlagAnalyticsEvent>();
        for (const item of uniqueEvents) {
          if (item.event.type === FEATURE_FLAG_ANALYTICS_EVENT_TYPE.EVALUATED) {
            candidateEvaluations.set(item.event.eventId, item.event);
          }
        }
        const externalIds = [
          ...new Set(
            exposureReferences.filter((id) => !candidateEvaluations.has(id)),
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
              },
            })
          : [];
        const storedById = new Map<
          string,
          (typeof storedEvaluations)[number]
        >();
        for (const item of storedEvaluations) {
          storedById.set(item.eventId, item);
        }

        for (const item of uniqueEvents) {
          if (item.sourceEvaluationEventId === null) continue;
          const exposure = item.event;
          if (exposure.type !== FEATURE_FLAG_ANALYTICS_EVENT_TYPE.EXPOSED) {
            throw new BadRequestException("Analytics exposure reference is invalid.");
          }
          const source =
            candidateEvaluations.get(item.sourceEvaluationEventId) ??
            storedById.get(item.sourceEvaluationEventId);
          if (
            !source ||
            source.flagKey !== exposure.flagKey ||
            (source.subjectId ?? null) !== (exposure.subjectId ?? null)
          ) {
            throw new BadRequestException(
              "Analytics exposure must reference an evaluation for the same flag and subject in this environment.",
            );
          }
        }
      }

      const inserted = await transaction.analyticsEvent.createMany({
        data: uniqueEvents.map(({ event, sourceEvaluationEventId }) => ({
          environmentId,
          eventId: event.eventId,
          schemaVersion: event.schemaVersion,
          eventType: event.type,
          flagKey: event.flagKey,
          occurredAt: new Date(event.occurredAt),
          subjectId: event.subjectId ?? null,
          sourceEvaluationEventId,
          payload: JSON.parse(stableJson(event)) as Prisma.InputJsonValue,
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
          payload: true,
        },
      });
      const storedById = new Map<string, (typeof stored)[number]>();
      for (const item of stored) {
        storedById.set(item.eventId, item);
      }

      for (const { event, sourceEvaluationEventId } of uniqueEvents) {
        const row = storedById.get(event.eventId);
        if (
          !row ||
          row.schemaVersion !== event.schemaVersion ||
          row.eventType !== event.type ||
          row.flagKey !== event.flagKey ||
          row.occurredAt.toISOString() !== event.occurredAt ||
          (row.subjectId ?? undefined) !== event.subjectId ||
          (row.sourceEvaluationEventId ?? null) !== sourceEvaluationEventId ||
          stableJson(row.payload) !== stableJson(event)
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
  }
}
