-- Build concurrently so applying this index does not block invitation
-- creation, acceptance or cancellation on a populated auth.invitation table.
-- The apply script verifies the existing index definition and validity first.
CREATE INDEX CONCURRENTLY IF NOT EXISTS invitation_org_status_created_id_idx
  ON auth.invitation ("organizationId", status, "createdAt" DESC, id DESC);
