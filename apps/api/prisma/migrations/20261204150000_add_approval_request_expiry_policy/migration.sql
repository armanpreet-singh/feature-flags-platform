-- APPROVAL-API-003: let organization owners choose the lifetime of new approval requests.
-- Existing requests keep their persisted expires_at; the default remains seven days.
ALTER TABLE "public"."approval_policy"
  ADD COLUMN "request_expiry_days" SMALLINT NOT NULL DEFAULT 7,
  ADD CONSTRAINT "approval_policy_request_expiry_days_check"
    CHECK ("request_expiry_days" BETWEEN 1 AND 30);

-- Resolve the current organization policy inside the insert transaction and anchor
-- the deadline to the inserted row's actual created_at timestamp.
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

  NEW."expires_at" := NEW."created_at"
    + make_interval(days => COALESCE(configured_days, 7)::INTEGER);
  RETURN NEW;
END;';
