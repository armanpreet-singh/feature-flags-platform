-- OBS-004 migration marker.
-- The supported db:migrate:deploy command applies this migration, then creates/repairs
-- analytics_event_rollup_occurred_idx with CREATE INDEX CONCURRENTLY outside Prisma's transaction.
SELECT 1;
