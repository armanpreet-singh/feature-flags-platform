-- APPROVAL-API-001: make requester cancellation an explicit terminal state.
ALTER TABLE "public"."approval_request"
  ADD COLUMN "cancelled_by" VARCHAR(255),
  ADD COLUMN "cancelled_at" TIMESTAMPTZ(6);

ALTER TABLE "public"."approval_request"
  DROP CONSTRAINT "approval_request_actor_non_empty_check",
  DROP CONSTRAINT "approval_request_status_check",
  DROP CONSTRAINT "approval_request_decision_state_check";

ALTER TABLE "public"."approval_request"
  ADD CONSTRAINT "approval_request_actor_non_empty_check"
    CHECK (
      char_length(btrim("requested_by")) BETWEEN 1 AND 255
      AND ("decided_by" IS NULL OR char_length(btrim("decided_by")) BETWEEN 1 AND 255)
      AND ("cancelled_by" IS NULL OR char_length(btrim("cancelled_by")) BETWEEN 1 AND 255)
    ),
  ADD CONSTRAINT "approval_request_status_check"
    CHECK ("status" IN ('pending', 'approved', 'rejected', 'cancelled')),
  ADD CONSTRAINT "approval_request_decision_state_check"
    CHECK (
      (
        "status" = 'pending'
        AND "decided_by" IS NULL
        AND "decided_at" IS NULL
        AND "cancelled_by" IS NULL
        AND "cancelled_at" IS NULL
      )
      OR (
        "status" IN ('approved', 'rejected')
        AND "decided_by" IS NOT NULL
        AND "decided_at" IS NOT NULL
        AND "cancelled_by" IS NULL
        AND "cancelled_at" IS NULL
      )
      OR (
        "status" = 'cancelled'
        AND "decided_by" IS NULL
        AND "decided_at" IS NULL
        AND "cancelled_by" IS NOT NULL
        AND "cancelled_by" = "requested_by"
        AND "cancelled_at" IS NOT NULL
      )
    );

-- The original requester is immutable; cancellation must always identify that actor.
CREATE OR REPLACE FUNCTION public.reject_approval_requester_reassignment()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."requested_by" IS DISTINCT FROM OLD."requested_by" THEN
    RAISE EXCEPTION 'Approval request requester is immutable'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "approval_request_requested_by_immutable"
BEFORE UPDATE OF "requested_by" ON "public"."approval_request"
FOR EACH ROW
EXECUTE FUNCTION public.reject_approval_requester_reassignment();
