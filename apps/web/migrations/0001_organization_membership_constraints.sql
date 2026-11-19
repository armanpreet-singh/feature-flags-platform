-- Better Auth 1.7.25 does not declare a composite unique constraint on
-- organization membership. Enforce one membership per user per organization
-- in PostgreSQL so concurrent requests cannot create duplicate memberships.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'auth.member'::regclass
      AND conname = 'member_organization_user_unique'
      AND contype = 'u'
  ) THEN
    ALTER TABLE auth."member"
      ADD CONSTRAINT member_organization_user_unique
      UNIQUE ("organizationId", "userId");
  END IF;
END
$$;

-- The unique constraint is ordered by organization first. This index supports
-- listing the organizations for a user without duplicating membership data.
CREATE INDEX IF NOT EXISTS member_user_id_idx
  ON auth."member" ("userId");
