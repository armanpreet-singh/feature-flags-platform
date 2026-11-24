import assert from "node:assert/strict";
import test from "node:test";

import {
  FEATURE_FLAG_ANALYTICS_EVENT_TYPE,
  FEATURE_FLAG_ANALYTICS_SCHEMA_VERSION,
  parseFeatureFlagAnalyticsEvent,
} from "@feature-flags/contracts/analytics";

const eventId = "a7c1b8d2-4f32-4d9a-8b11-7c9d1e5a2f30";
const evaluationEventId = "b8d2c9e3-5a43-4eab-9c22-8d0e2f6b3a41";
const occurredAt = "2026-11-23T12:00:00.123Z";
const subjectId = "a".repeat(64);

test("version-1 evaluation events retain only the canonical decision fields", () => {
  const parsed = parseFeatureFlagAnalyticsEvent({
    schemaVersion: FEATURE_FLAG_ANALYTICS_SCHEMA_VERSION,
    eventId,
    occurredAt,
    flagKey: "checkout-v2",
    subjectId,
    type: FEATURE_FLAG_ANALYTICS_EVENT_TYPE.EVALUATED,
    value: false,
    reason: "TARGETING",
  });

  assert.deepEqual(parsed, {
    schemaVersion: 1,
    eventId,
    occurredAt,
    flagKey: "checkout-v2",
    subjectId,
    type: "feature_flag.evaluated",
    value: false,
    reason: "TARGETING",
  });
});

test("evaluation events may omit subject-level attribution", () => {
  const parsed = parseFeatureFlagAnalyticsEvent({
    schemaVersion: 1,
    eventId,
    occurredAt,
    flagKey: "checkout-v2",
    type: "feature_flag.evaluated",
    value: true,
    reason: "CONFIGURED",
  });

  assert.deepEqual(parsed, {
    schemaVersion: 1,
    eventId,
    occurredAt,
    flagKey: "checkout-v2",
    type: "feature_flag.evaluated",
    value: true,
    reason: "CONFIGURED",
  });
});

test("exposure events link back to an evaluation without repeating its decision", () => {
  const parsed = parseFeatureFlagAnalyticsEvent({
    schemaVersion: 1,
    eventId,
    occurredAt,
    flagKey: "checkout-v2",
    subjectId,
    type: FEATURE_FLAG_ANALYTICS_EVENT_TYPE.EXPOSED,
    evaluationEventId,
  });

  assert.deepEqual(parsed, {
    schemaVersion: 1,
    eventId,
    occurredAt,
    flagKey: "checkout-v2",
    subjectId,
    type: "feature_flag.exposed",
    evaluationEventId,
  });
});

test("the parser returns a canonical copy rather than the caller's object", () => {
  const input = {
    schemaVersion: 1,
    eventId,
    occurredAt,
    flagKey: "checkout-v2",
    type: "feature_flag.evaluated",
    value: true,
    reason: "ROLLOUT",
  };

  const parsed = parseFeatureFlagAnalyticsEvent(input);
  assert.deepEqual(parsed, input);
  assert.notEqual(parsed, input);
});

test("unknown versions, event names and evaluation reasons are rejected", () => {
  const base = {
    schemaVersion: 1,
    eventId,
    occurredAt,
    flagKey: "checkout-v2",
    type: "feature_flag.evaluated",
    value: true,
    reason: "CONFIGURED",
  };

  for (const input of [
    { ...base, schemaVersion: 0 },
    { ...base, schemaVersion: 2 },
    { ...base, type: "feature_flag.changed" },
    { ...base, reason: "UNKNOWN" },
    { ...base, reason: "DEFAULT " },
  ]) {
    assert.equal(parseFeatureFlagAnalyticsEvent(input), null);
  }
});

test("malformed identifiers, timestamps, keys and decision values are rejected", () => {
  const base = {
    schemaVersion: 1,
    eventId,
    occurredAt,
    flagKey: "checkout-v2",
    type: "feature_flag.evaluated",
    value: true,
    reason: "CONFIGURED",
  };

  for (const input of [
    { ...base, eventId: "not-a-uuid" },
    { ...base, eventId: "a7c1b8d2-4f32-1d9a-8b11-7c9d1e5a2f30" },
    { ...base, occurredAt: "2026-11-23T12:00:00Z" },
    { ...base, occurredAt: "2026-02-30T12:00:00.123Z" },
    { ...base, occurredAt: "2026-11-23T13:00:00.123+01:00" },
    { ...base, flagKey: "Not-valid" },
    { ...base, value: "true" },
    { ...base, value: 1 },
  ]) {
    assert.equal(parseFeatureFlagAnalyticsEvent(input), null);
  }
});

test("subject identifiers must be opaque lowercase SHA-256 HMAC digests", () => {
  const base = {
    schemaVersion: 1,
    eventId,
    occurredAt,
    flagKey: "checkout-v2",
    type: "feature_flag.evaluated",
    value: true,
    reason: "CONFIGURED",
  };

  for (const value of [
    "",
    "user-123",
    "A".repeat(64),
    "a".repeat(63),
    "a".repeat(65),
    null,
    42,
  ]) {
    assert.equal(
      parseFeatureFlagAnalyticsEvent({ ...base, subjectId: value }),
      null,
    );
  }
});

test("exposure references must be valid and cannot reference the event itself", () => {
  const base = {
    schemaVersion: 1,
    eventId,
    occurredAt,
    flagKey: "checkout-v2",
    type: "feature_flag.exposed",
    evaluationEventId,
  };

  assert.deepEqual(parseFeatureFlagAnalyticsEvent(base), base);
  assert.equal(
    parseFeatureFlagAnalyticsEvent({ ...base, evaluationEventId: eventId }),
    null,
  );
  assert.equal(
    parseFeatureFlagAnalyticsEvent({ ...base, evaluationEventId: "bad-id" }),
    null,
  );
});

test("tenant selectors, raw identity, context, credentials and network metadata are rejected", () => {
  const base = {
    schemaVersion: 1,
    eventId,
    occurredAt,
    flagKey: "checkout-v2",
    type: "feature_flag.evaluated",
    value: true,
    reason: "CONFIGURED",
  };

  for (const [key, value] of [
    ["userId", "raw-user-id"],
    ["attributes", { plan: "pro" }],
    ["context", { userId: "raw-user-id" }],
    ["organizationId", "org-1"],
    ["projectId", "project-1"],
    ["environmentId", "environment-1"],
    ["credential", "ff_eval_secret"],
    ["authorization", "Bearer ff_eval_secret"],
    ["ipAddress", "192.0.2.1"],
    ["userAgent", "example"],
    ["flagValue", true],
  ]) {
    assert.equal(
      parseFeatureFlagAnalyticsEvent({ ...base, [key]: value }),
      null,
      key,
    );
  }
});

test("strict parsing rejects arrays, class instances, inherited values, accessors and symbols", () => {
  class EventLike {
    schemaVersion = 1;
    eventId = "a7c1b8d2-4f32-4d9a-8b11-7c9d1e5a2f30";
    occurredAt = "2026-11-23T12:00:00.123Z";
    flagKey = "checkout-v2";
    type = "feature_flag.evaluated";
    value = true;
    reason = "CONFIGURED";
  }

  const inherited = Object.create({
    schemaVersion: 1,
    eventId,
    occurredAt,
    flagKey: "checkout-v2",
    type: "feature_flag.evaluated",
    value: true,
    reason: "CONFIGURED",
  });
  const accessor = {};
  Object.defineProperties(accessor, {
    schemaVersion: { enumerable: true, value: 1 },
    eventId: { enumerable: true, value: eventId },
    occurredAt: { enumerable: true, value: occurredAt },
    flagKey: { enumerable: true, value: "checkout-v2" },
    type: { enumerable: true, value: "feature_flag.evaluated" },
    value: { enumerable: true, value: true },
    reason: { enumerable: true, get: () => "CONFIGURED" },
  });
  const withSymbol = {
    schemaVersion: 1,
    eventId,
    occurredAt,
    flagKey: "checkout-v2",
    type: "feature_flag.evaluated",
    value: true,
    reason: "CONFIGURED",
    [Symbol("extra")]: "not allowed",
  };

  for (const input of [
    null,
    undefined,
    [],
    "feature_flag.evaluated",
    new EventLike(),
    inherited,
    accessor,
    withSymbol,
  ]) {
    assert.equal(parseFeatureFlagAnalyticsEvent(input), null);
  }
});

test("experiment exposure events require a deterministic variant, evaluation reference and subject", () => {
  const input = {
    schemaVersion: 1,
    eventId,
    occurredAt,
    flagKey: "checkout-v2",
    type: "experiment.exposed",
    experimentId: "c9e3d0f4-6b54-4fbc-ad33-9e1f3a7c4b52",
    variantKey: "treatment",
    evaluationEventId,
    subjectId,
  };

  assert.deepEqual(parseFeatureFlagAnalyticsEvent(input), input);
  for (const invalid of [
    { ...input, experimentId: "not-a-uuid" },
    { ...input, variantKey: "Treatment" },
    { ...input, variantKey: "bad_key" },
    { ...input, evaluationEventId: eventId },
    { ...input, subjectId: undefined },
  ]) {
    assert.equal(parseFeatureFlagAnalyticsEvent(invalid), null);
  }
});

test("experiment conversion events require a prior exposure and stable conversion key", () => {
  const input = {
    schemaVersion: 1,
    eventId,
    occurredAt,
    flagKey: "checkout-v2",
    type: "experiment.converted",
    experimentId: "c9e3d0f4-6b54-4fbc-ad33-9e1f3a7c4b52",
    variantKey: "treatment",
    conversionKey: "purchase-complete",
    exposureEventId: evaluationEventId,
    subjectId,
  };

  assert.deepEqual(parseFeatureFlagAnalyticsEvent(input), input);
  for (const invalid of [
    { ...input, variantKey: "Treatment" },
    { ...input, conversionKey: "Purchase_Complete" },
    { ...input, conversionKey: "" },
    { ...input, exposureEventId: eventId },
    { ...input, subjectId: undefined },
  ]) {
    assert.equal(parseFeatureFlagAnalyticsEvent(invalid), null);
  }
});
