-- Support the bounded pending-invitation administration query without a
-- per-request sequential scan and sort for each organization.
CREATE INDEX IF NOT EXISTS invitation_org_status_created_id_idx
  ON auth.invitation ("organizationId", status, "createdAt" DESC, id DESC);
