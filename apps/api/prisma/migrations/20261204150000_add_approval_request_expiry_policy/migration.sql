-- APPROVAL-API-003: let organization owners choose the lifetime of new approval requests.
-- Existing requests keep their persisted expires_at; the default remains seven days.
ALTER TABLE "public"."approval_policy"
  ADD COLUMN "request_expiry_days" SMALLINT NOT NULL DEFAULT 7,
  ADD CONSTRAINT "approval_policy_request_expiry_days_check"
    CHECK ("request_expiry_days" BETWEEN 1 AND 30);

-- Resolve the current organization policy inside the insert transaction and anchor
-- the deadline to the inserted row's actual created_at timestamp. Keep the seven-day
-- fallback aligned with DEFAULT_REQUEST_EXPIRY_DAYS in approval.service.ts.
CREATE OR REPLACE FUNCTION "public"."set_approval_request_expiry"()
RETURNS trigger
LANGUAGE plpgsql
AS 'DECLARE
  configured_days SMALLINT;
BEGIN
  SELECT "request_expiry_days"
    INTO configured_days
    FROM "public"."approval_policy"
    WHERE "organization_id" = NEW."organization_id";

  -- The trigger owns expires_at and intentionally overrides caller-supplied values;
  -- clients cannot bypass the organization policy with an explicit deadline.
  NEW."expires_at" := NEW."created_at"
    + make_interval(days => COALESCE(configured_days, 7)::INTEGER);
  RETURN NEW;
END;'
SET search_path = public, pg_temp;

-- Rebind the trigger explicitly so this migration cannot silently update an unused
-- function if a prior trigger name ever diverged.
DROP TRIGGER IF EXISTS "approval_request_set_expiry" ON "public"."approval_request";
CREATE TRIGGER "approval_request_set_expiry"
BEFORE INSERT ON "public"."approval_request"
FOR EACH ROW
EXECUTE FUNCTION "public"."set_approval_request_expiry"();
