-- APPROVAL-API-002: give pending approvals a fixed seven-day lifetime.
ALTER TABLE "public"."approval_request"
  ADD COLUMN "expires_at" TIMESTAMPTZ(6),
  ADD COLUMN "expired_at" TIMESTAMPTZ(6);

-- Preserve all existing requests and give them the same lifetime as new requests.
UPDATE "public"."approval_request"
SET "expires_at" = "created_at" + INTERVAL '7 days'
WHERE "expires_at" IS NULL;

ALTER TABLE "public"."approval_request"
  ALTER COLUMN "expires_at"
    SET DEFAULT (CURRENT_TIMESTAMP + INTERVAL '7 days'),
  ALTER COLUMN "expires_at" SET NOT NULL,
  DROP CONSTRAINT "approval_request_status_check",
  DROP CONSTRAINT "approval_request_decision_state_check";

ALTER TABLE "public"."approval_request"
  ADD CONSTRAINT "approval_request_status_check"
    CHECK ("status" IN ('pending', 'approved', 'rejected', 'cancelled', 'expired')),
  ADD CONSTRAINT "approval_request_expiry_after_creation_check"
    CHECK ("expires_at" > "created_at"),
  ADD CONSTRAINT "approval_request_decision_state_check"
    CHECK (
      (
        "status" = 'pending'
        AND "decided_by" IS NULL
        AND "decided_at" IS NULL
        AND "cancelled_by" IS NULL
        AND "cancelled_at" IS NULL
        AND "expired_at" IS NULL
      )
      OR (
        "status" IN ('approved', 'rejected')
        AND "decided_by" IS NOT NULL
        AND "decided_at" IS NOT NULL
        AND "cancelled_by" IS NULL
        AND "cancelled_at" IS NULL
        AND "expired_at" IS NULL
      )
      OR (
        "status" = 'cancelled'
        AND "decided_by" IS NULL
        AND "decided_at" IS NULL
        AND "cancelled_by" IS NOT NULL
        AND "cancelled_by" = "requested_by"
        AND "cancelled_at" IS NOT NULL
        AND "expired_at" IS NULL
      )
      OR (
        "status" = 'expired'
        AND "decided_by" IS NULL
        AND "decided_at" IS NULL
        AND "cancelled_by" IS NULL
        AND "cancelled_at" IS NULL
        AND "expired_at" IS NOT NULL
        AND "expired_at" >= "expires_at"
      )
    );

-- Derive the new deadline from the row's actual creation timestamp, not
-- the transaction start or the application clock.
CREATE FUNCTION "public"."set_approval_request_expiry"()
RETURNS trigger
LANGUAGE plpgsql
AS 'BEGIN
  NEW."expires_at" := NEW."created_at" + INTERVAL ''7 days'';
  RETURN NEW;
END;';

CREATE TRIGGER "approval_request_set_expiry"
BEFORE INSERT ON "public"."approval_request"
FOR EACH ROW
EXECUTE FUNCTION "public"."set_approval_request_expiry"();

-- Expiry processing reads only due pending requests in stable deadline order.
CREATE INDEX "approval_request_pending_expiry_idx"
  ON "public"."approval_request" ("expires_at" ASC, "id" ASC)
  WHERE "status" = 'pending';
