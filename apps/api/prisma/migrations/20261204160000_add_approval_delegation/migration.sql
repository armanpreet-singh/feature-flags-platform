-- APPROVAL-API-004: organization-scoped, accepted, time-bounded approval delegation.
-- The opt-in defaults off; no existing request is retroactively assigned delegates.
ALTER TABLE "public"."approval_policy"
  ADD COLUMN "approval_delegation_enabled" BOOLEAN NOT NULL DEFAULT FALSE;

-- Existing requests remain on the legacy direct owner/admin authorization path.
-- New requests set this timestamp only after their immutable voter snapshot is written.
ALTER TABLE "public"."approval_request"
  ADD COLUMN "approver_snapshot_created_at" TIMESTAMPTZ(6),
  ADD CONSTRAINT "approval_request_id_organization_id_key"
    UNIQUE ("id", "organization_id");

CREATE TABLE "public"."approval_delegation" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" TEXT NOT NULL,
  "delegator_subject" VARCHAR(255) NOT NULL,
  "delegate_subject" VARCHAR(255) NOT NULL,
  "status" VARCHAR(16) NOT NULL DEFAULT 'pending',
  "duration_days" SMALLINT NOT NULL DEFAULT 30,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
  "accepted_at" TIMESTAMPTZ(6),
  "declined_at" TIMESTAMPTZ(6),
  "revoked_at" TIMESTAMPTZ(6),
  "revoked_by" VARCHAR(255),
  "expired_at" TIMESTAMPTZ(6),
  "expires_at" TIMESTAMPTZ(6) NOT NULL DEFAULT (CURRENT_TIMESTAMP + INTERVAL '30 days'),
  CONSTRAINT "approval_delegation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "approval_delegation_id_organization_id_key" UNIQUE ("id", "organization_id"),
  CONSTRAINT "approval_delegation_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "auth"."organization"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "approval_delegation_distinct_subjects_check"
    CHECK ("delegator_subject" <> "delegate_subject"),
  CONSTRAINT "approval_delegation_status_check"
    CHECK ("status" IN ('pending', 'active', 'declined', 'revoked', 'expired')),
  CONSTRAINT "approval_delegation_duration_days_check"
    CHECK ("duration_days" BETWEEN 1 AND 30),
  CONSTRAINT "approval_delegation_expiry_check"
    CHECK (
      "expires_at" > "created_at"
      AND "expires_at" <= "created_at" + make_interval(days => "duration_days"::INTEGER)
    ),
  CONSTRAINT "approval_delegation_state_check"
    CHECK (
      (
        "status" = 'pending'
        AND "accepted_at" IS NULL
        AND "declined_at" IS NULL
        AND "revoked_at" IS NULL
        AND "revoked_by" IS NULL
        AND "expired_at" IS NULL
      )
      OR (
        "status" = 'active'
        AND "accepted_at" IS NOT NULL
        AND "declined_at" IS NULL
        AND "revoked_at" IS NULL
        AND "revoked_by" IS NULL
        AND "expired_at" IS NULL
      )
      OR (
        "status" = 'declined'
        AND "accepted_at" IS NULL
        AND "declined_at" IS NOT NULL
        AND "revoked_at" IS NULL
        AND "revoked_by" IS NULL
        AND "expired_at" IS NULL
      )
      OR (
        "status" = 'revoked'
        AND "declined_at" IS NULL
        AND "revoked_at" IS NOT NULL
        AND "revoked_by" IS NOT NULL
        AND "expired_at" IS NULL
      )
      OR (
        "status" = 'expired'
        AND "declined_at" IS NULL
        AND "revoked_at" IS NULL
        AND "revoked_by" IS NULL
        AND "expired_at" IS NOT NULL
        AND "expired_at" >= "expires_at"
      )
    )
);

CREATE INDEX "approval_delegation_org_delegator_status_idx"
  ON "public"."approval_delegation" ("organization_id", "delegator_subject", "status");
CREATE INDEX "approval_delegation_org_delegate_status_idx"
  ON "public"."approval_delegation" ("organization_id", "delegate_subject", "status");

-- Pending grants reserve both the grantor's outgoing slot and the delegate's
-- incoming slot. Expired rows are lazily transitioned before a new grant is made.
CREATE UNIQUE INDEX "approval_delegation_one_outgoing_idx"
  ON "public"."approval_delegation" ("organization_id", "delegator_subject")
  WHERE "status" IN ('pending', 'active');
CREATE UNIQUE INDEX "approval_delegation_one_incoming_idx"
  ON "public"."approval_delegation" ("organization_id", "delegate_subject")
  WHERE "status" IN ('pending', 'active');

CREATE FUNCTION "public"."set_approval_delegation_expiry"()
RETURNS trigger
LANGUAGE plpgsql
AS 'BEGIN
  NEW."created_at" := clock_timestamp();
  NEW."expires_at" := NEW."created_at"
    + make_interval(days => NEW."duration_days"::INTEGER);
  RETURN NEW;
END;'
SET search_path = public, pg_temp;

CREATE TRIGGER "approval_delegation_set_expiry"
BEFORE INSERT ON "public"."approval_delegation"
FOR EACH ROW
EXECUTE FUNCTION "public"."set_approval_delegation_expiry"();

CREATE TABLE "public"."approval_request_approver" (
  "approval_request_id" UUID NOT NULL,
  "organization_id" TEXT NOT NULL,
  "approver_subject" VARCHAR(255) NOT NULL,
  "source" VARCHAR(16) NOT NULL,
  "delegation_id" UUID,
  "delegator_subject" VARCHAR(255),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT "approval_request_approver_pkey"
    PRIMARY KEY ("approval_request_id", "approver_subject"),
  CONSTRAINT "approval_request_approver_request_fkey"
    FOREIGN KEY ("approval_request_id", "organization_id")
    REFERENCES "public"."approval_request"("id", "organization_id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "approval_request_approver_delegation_fkey"
    FOREIGN KEY ("delegation_id", "organization_id")
    REFERENCES "public"."approval_delegation"("id", "organization_id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "approval_request_approver_source_check"
    CHECK (
      ("source" = 'direct' AND "delegation_id" IS NULL AND "delegator_subject" IS NULL)
      OR
      ("source" = 'delegated' AND "delegation_id" IS NOT NULL AND "delegator_subject" IS NOT NULL)
    )
);

CREATE INDEX "approval_request_approver_org_subject_idx"
  ON "public"."approval_request_approver" ("organization_id", "approver_subject", "approval_request_id");
CREATE INDEX "approval_request_approver_delegation_idx"
  ON "public"."approval_request_approver" ("delegation_id");

ALTER TABLE "public"."approval_decision"
  ADD COLUMN "delegation_id" UUID,
  ADD COLUMN "delegator_subject" VARCHAR(255),
  ADD CONSTRAINT "approval_decision_delegation_fkey"
    FOREIGN KEY ("delegation_id") REFERENCES "public"."approval_delegation"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "approval_decision_delegation_context_check"
    CHECK (
      ("delegation_id" IS NULL AND "delegator_subject" IS NULL)
      OR
      ("delegation_id" IS NOT NULL AND "delegator_subject" IS NOT NULL)
    );

CREATE INDEX "approval_decision_delegation_idx"
  ON "public"."approval_decision" ("delegation_id");
