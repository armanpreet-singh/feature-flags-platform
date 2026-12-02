import assert from "node:assert/strict";
import test from "node:test";

import {
  REGION_CONFIGURATION_INVALIDATION_TYPE,
  REGION_CONFIGURATION_INVALIDATION_VERSION,
  classifyRegionConfigurationInvalidation,
  createRegionConfigurationInvalidation,
  parseRegionConfigurationInvalidation,
} from "@feature-flags/contracts/realtime";

const BASELINE = { writerEpoch: "1", revision: "10" };
const CREDENTIAL_FREE_EVENT = {
  type: REGION_CONFIGURATION_INVALIDATION_TYPE,
  version: REGION_CONFIGURATION_INVALIDATION_VERSION,
  writerEpoch: "1",
  revision: "11",
};

test("creates and parses the exact internal region invalidation envelope", () => {
  const event = createRegionConfigurationInvalidation({
    writerEpoch: "1",
    revision: "11",
  });
  assert.deepEqual(event, CREDENTIAL_FREE_EVENT);
  assert.deepEqual(parseRegionConfigurationInvalidation(event), event);
});

test("accepts the PostgreSQL BIGINT boundary without converting counters to Number", () => {
  const maximum = "9223372036854775807";
  const event = createRegionConfigurationInvalidation({
    writerEpoch: maximum,
    revision: maximum,
  });
  assert.equal(event.writerEpoch, maximum);
  assert.equal(event.revision, maximum);
  assert.deepEqual(parseRegionConfigurationInvalidation(event), event);

  assert.throws(
    () => createRegionConfigurationInvalidation({
      writerEpoch: "9223372036854775808",
      revision: "1",
    }),
    /PostgreSQL BIGINT range/u,
  );
  assert.throws(
    () => createRegionConfigurationInvalidation({
      writerEpoch: "1",
      revision: "9223372036854775808",
    }),
    /PostgreSQL BIGINT range/u,
  );
});

test("strict parser rejects unsupported, malformed and sensitive payloads", () => {
  for (const value of [
    null,
    undefined,
    [],
    "region.invalidate",
    { ...CREDENTIAL_FREE_EVENT, type: "evaluation.refresh" },
    { ...CREDENTIAL_FREE_EVENT, version: 2 },
    { ...CREDENTIAL_FREE_EVENT, writerEpoch: "0" },
    { ...CREDENTIAL_FREE_EVENT, revision: "0" },
    { ...CREDENTIAL_FREE_EVENT, writerEpoch: "-1" },
    { ...CREDENTIAL_FREE_EVENT, revision: "+1" },
    { ...CREDENTIAL_FREE_EVENT, revision: "01" },
    { ...CREDENTIAL_FREE_EVENT, revision: "1.0" },
    { ...CREDENTIAL_FREE_EVENT, revision: "1e2" },
    { ...CREDENTIAL_FREE_EVENT, revision: 11 },
    { ...CREDENTIAL_FREE_EVENT, revision: "9223372036854775808" },
    { ...CREDENTIAL_FREE_EVENT, environmentId: "environment-secret" },
    { ...CREDENTIAL_FREE_EVENT, organizationId: "org-secret" },
    { ...CREDENTIAL_FREE_EVENT, flagKey: "checkout-v2" },
    { ...CREDENTIAL_FREE_EVENT, configuration: { enabled: true } },
    { ...CREDENTIAL_FREE_EVENT, credential: "ff_eval_secret" },
  ]) {
    assert.equal(parseRegionConfigurationInvalidation(value), null);
  }

  const accessor = {};
  Object.defineProperties(accessor, {
    type: { enumerable: true, get: () => REGION_CONFIGURATION_INVALIDATION_TYPE },
    version: { enumerable: true, value: REGION_CONFIGURATION_INVALIDATION_VERSION },
    writerEpoch: { enumerable: true, value: "1" },
    revision: { enumerable: true, value: "11" },
  });
  assert.equal(parseRegionConfigurationInvalidation(accessor), null);

  const withSymbol = {
    ...CREDENTIAL_FREE_EVENT,
    [Symbol("extra")]: "not allowed",
  };
  assert.equal(parseRegionConfigurationInvalidation(withSymbol), null);
});

test("ignores duplicate, replayed and out-of-order messages", () => {
  const duplicate = classifyRegionConfigurationInvalidation(
    BASELINE,
    BASELINE,
    BASELINE,
  );
  assert.deepEqual(duplicate, {
    action: "ignore",
    reason: "duplicate_or_stale",
  });

  const older = classifyRegionConfigurationInvalidation(
    BASELINE,
    { writerEpoch: "1", revision: "9" },
    { writerEpoch: "1", revision: "20" },
  );
  assert.deepEqual(older, {
    action: "ignore",
    reason: "duplicate_or_stale",
  });

  const delayedOldWriter = classifyRegionConfigurationInvalidation(
    { writerEpoch: "2", revision: "1" },
    { writerEpoch: "1", revision: "999" },
    { writerEpoch: "2", revision: "1" },
  );
  assert.deepEqual(delayedOldWriter, {
    action: "ignore",
    reason: "duplicate_or_stale",
  });
});

test("waits for an asynchronous regional replica before publishing refresh", () => {
  const disposition = classifyRegionConfigurationInvalidation(
    BASELINE,
    { writerEpoch: "1", revision: "11" },
    { writerEpoch: "1", revision: "10" },
  );
  assert.deepEqual(disposition, {
    action: "wait_for_replica",
    required: { writerEpoch: "1", revision: "11" },
    available: { writerEpoch: "1", revision: "10" },
  });
});

test("publishes a contiguous invalidation only after the replica has caught up", () => {
  const disposition = classifyRegionConfigurationInvalidation(
    BASELINE,
    { writerEpoch: "1", revision: "11" },
    { writerEpoch: "1", revision: "11" },
  );
  assert.deepEqual(disposition, {
    action: "publish_refresh",
    version: { writerEpoch: "1", revision: "11" },
  });
});

test("a revision gap requires a fresh snapshot before refresh publication", () => {
  const disposition = classifyRegionConfigurationInvalidation(
    BASELINE,
    { writerEpoch: "1", revision: "15" },
    { writerEpoch: "1", revision: "16" },
  );
  assert.deepEqual(disposition, {
    action: "resynchronize",
    version: { writerEpoch: "1", revision: "15" },
    reason: "revision_gap",
    skippedRevisions: "4",
  });
});

test("a writer epoch change requires full resynchronization and remains fenced", () => {
  const behindReplica = classifyRegionConfigurationInvalidation(
    BASELINE,
    { writerEpoch: "2", revision: "1" },
    { writerEpoch: "1", revision: "999" },
  );
  assert.equal(behindReplica.action, "wait_for_replica");

  const caughtUp = classifyRegionConfigurationInvalidation(
    BASELINE,
    { writerEpoch: "2", revision: "1" },
    { writerEpoch: "2", revision: "1" },
  );
  assert.deepEqual(caughtUp, {
    action: "resynchronize",
    version: { writerEpoch: "2", revision: "1" },
    reason: "writer_epoch_changed",
    skippedRevisions: "0",
  });
});

test("large revision gaps remain exact decimal strings", () => {
  const disposition = classifyRegionConfigurationInvalidation(
    { writerEpoch: "1", revision: "1" },
    { writerEpoch: "1", revision: "9007199254740993" },
    { writerEpoch: "1", revision: "9007199254740993" },
  );
  assert.equal(disposition.action, "resynchronize");
  if (disposition.action !== "resynchronize") {
    assert.fail("expected a full resynchronization after the skipped revisions");
  }
  assert.equal(disposition.skippedRevisions, "9007199254740991");
  assert.equal(disposition.reason, "revision_gap");
});

test("invalid protocol versions and PostgreSQL counters are rejected by the classifier", () => {
  assert.throws(
    () => classifyRegionConfigurationInvalidation(
      { writerEpoch: "0", revision: "0" },
      { writerEpoch: "0", revision: "11" },
      { writerEpoch: "0", revision: "11" },
    ),
    /must be positive/u,
  );
  assert.throws(
    () => classifyRegionConfigurationInvalidation(
      { writerEpoch: "0", revision: "10" },
      { writerEpoch: "1", revision: "11" },
      { writerEpoch: "1", revision: "11" },
    ),
    /bootstrap version/u,
  );
  assert.throws(
    () => classifyRegionConfigurationInvalidation(
      BASELINE,
      { writerEpoch: "1", revision: "9223372036854775808" },
      { writerEpoch: "1", revision: "11" },
    ),
    /PostgreSQL BIGINT range/u,
  );
});
