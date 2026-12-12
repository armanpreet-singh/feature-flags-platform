-- NON-TRANSACTIONAL: apply only through tooling/apply-organization-constraints.mjs.
-- This file is intentionally excluded from the transactional migration batch.
-- CREATE INDEX CONCURRENTLY is forbidden inside a transaction block.
-- IF NOT EXISTS alone does not inspect or repair an invalid pre-existing index;
-- the apply script serializes invocations, repairs failed builds and validates
-- the catalog definition before reporting success.
CREATE INDEX CONCURRENTLY IF NOT EXISTS invitation_org_status_created_id_idx
  ON auth.invitation ("organizationId", status, "createdAt" DESC, id DESC);
