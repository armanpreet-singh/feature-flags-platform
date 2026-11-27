-- OBS-004: daily rollups scan a global occurred_at window across all environments.
-- Keep this migration non-transactional: PostgreSQL does not allow CONCURRENTLY in a transaction block.
-- Remove an invalid/incomplete remnant from an interrupted previous attempt before rebuilding.
DROP INDEX CONCURRENTLY IF EXISTS "public"."analytics_event_rollup_occurred_idx";
CREATE INDEX CONCURRENTLY "analytics_event_rollup_occurred_idx"
  ON "public"."analytics_event" ("occurred_at");

COMMENT ON INDEX "public"."analytics_event_rollup_occurred_idx" IS
  'OBS-004: supports cross-environment UTC daily rollup date windows';
