export const PENDING_INVITATION_ADMIN_INDEX_REGCLASS =
  "auth.invitation_org_status_created_id_idx";

export const PENDING_INVITATION_ADMIN_INDEX_COLUMNS =
  '("organizationId", status, "createdAt" DESC, id DESC)';
