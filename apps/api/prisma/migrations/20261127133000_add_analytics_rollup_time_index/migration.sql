-- OBS-004: daily rollups are cross-environment and filter by occurred_at.
-- The partial predicate matches the only event types that contribute to rollup counters.
CREATE INDEX "analytics_event_rollup_occurred_idx"
  ON "public"."analytics_event" ("occurred_at")
  WHERE "event_type" IN ('feature_flag.evaluated', 'feature_flag.exposed');

COMMENT ON INDEX "public"."analytics_event_rollup_occurred_idx" IS
  'OBS-004: supports global UTC daily rollup date windows for evaluation/exposure events';
