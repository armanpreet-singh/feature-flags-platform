/**
 * Compile-only verification for the shared strict TypeScript baseline and
 * stable shared contracts. This file intentionally contains no runtime
 * application behavior.
 */

import type {
  CreateFeatureFlagsClient,
  FeatureFlagsClient,
  FeatureFlagsClientOptions,
  FeatureFlagsContext,
} from "../packages/sdk/src/index.js";
import {
  parseFeatureFlagAnalyticsEvent,
  type FeatureFlagEvaluationEvent,
  type FeatureFlagExposureEvent,
} from "../packages/contracts/src/analytics/index.js";

type FlagAttributeValue = boolean | number | string;
type FlagAttributes = Readonly<Record<string, FlagAttributeValue>>;

function readAttribute(
  attributes: FlagAttributes,
  key: string,
): FlagAttributeValue | undefined {
  return attributes[key];
}

const emptyAttributes: FlagAttributes = {};
void readAttribute(emptyAttributes, "plan");

// strictNullChecks must reject assigning undefined to a required string.
// @ts-expect-error strict null checking is required by the shared baseline.
const invalidString: string = undefined;
void invalidString;

// noUncheckedIndexedAccess must account for absent dynamic record keys.
// @ts-expect-error a record lookup may not contain the requested key.
const invalidAttribute: FlagAttributeValue = emptyAttributes["missing"];
void invalidAttribute;

// strict mode must reject an untyped function parameter.
// @ts-expect-error implicit any parameters are not permitted.
function implicitAny(value) {
  return value;
}
void implicitAny;

const sdkContext: FeatureFlagsContext = {
  userId: "user-123",
  attributes: {
    plan: "enterprise",
    active: true,
    spend: 42,
    nullable: null,
  },
};
const sdkOptions: FeatureFlagsClientOptions = {
  apiUrl: "https://api.example.test",
  credential: "ff_eval_example",
};
const sdkClient: FeatureFlagsClient = {
  async evaluateBoolean(_flagKey, _context, defaultValue) {
    return defaultValue;
  },
  subscribeToRefresh(_onRefresh, _options) {
    return {
      closed: false,
      close() {},
    };
  },
};
const createFeatureFlagsClient: CreateFeatureFlagsClient = (_options) => sdkClient;
void sdkContext;
void sdkOptions;
void createFeatureFlagsClient;

// The explicit default argument is part of the public Boolean API.
// @ts-expect-error every Boolean evaluation call requires its caller default.
const missingDefaultValue = sdkClient.evaluateBoolean("checkout-v2", sdkContext);
void missingDefaultValue;

// The public context/options must not become tenant/environment selectors.
const invalidContext = {
  userId: "user-123",
  // @ts-expect-error organization selection is not caller-controlled evaluation context.
  organizationId: "org-1",
} satisfies FeatureFlagsContext;
void invalidContext;

const invalidOptions = {
  apiUrl: "https://api.example.test",
  credential: "ff_eval_example",
  // @ts-expect-error the credential fixes the environment; callers cannot select it.
  environmentId: "environment-1",
} satisfies FeatureFlagsClientOptions;
void invalidOptions;

const evaluationAnalyticsEvent = {
  schemaVersion: 1,
  eventId: "a7c1b8d2-4f32-4d9a-8b11-7c9d1e5a2f30",
  occurredAt: "2026-11-23T12:00:00.123Z",
  flagKey: "checkout-v2",
  type: "feature_flag.evaluated",
  value: true,
  reason: "CONFIGURED",
} satisfies FeatureFlagEvaluationEvent;

const exposureAnalyticsEvent = {
  schemaVersion: 1,
  eventId: "b8d2c9e3-5a43-4eab-9c22-8d0e2f6b3a41",
  occurredAt: "2026-11-23T12:00:01.123Z",
  flagKey: "checkout-v2",
  type: "feature_flag.exposed",
  evaluationEventId: evaluationAnalyticsEvent.eventId,
} satisfies FeatureFlagExposureEvent;

void parseFeatureFlagAnalyticsEvent(evaluationAnalyticsEvent);
void parseFeatureFlagAnalyticsEvent(exposureAnalyticsEvent);

// Analytics payloads must not accept raw identities or caller-selected scope.
const invalidAnalyticsEvent = {
  ...evaluationAnalyticsEvent,
  // @ts-expect-error raw user identifiers are excluded from analytics events.
  userId: "user-123",
} satisfies FeatureFlagEvaluationEvent;
void invalidAnalyticsEvent;
