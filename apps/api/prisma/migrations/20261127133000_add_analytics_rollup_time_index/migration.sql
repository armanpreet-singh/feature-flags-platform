-- OBS-004: daily rollups scan a global occurred_at window across all environments.
-- The analytics_event schema constraint currently permits only evaluation and exposure events.
CREATE INDEX "analytics_event_rollup_occurred_idx"
  ON "public"."analytics_event" ("occurred_at");

COMMENT ON INDEX "public"."analytics_event_rollup_occurred_idx" IS
  'OBS-004: supports cross-environment UTC daily rollup date windows';
