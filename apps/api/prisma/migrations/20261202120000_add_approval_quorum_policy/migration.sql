-- ADV-003: organization-configurable approval quorums and durable distinct-person votes.
ALTER TABLE "public"."approval_request"
  ADD COLUMN "required_approvals" SMALLINT NOT NULL DEFAULT 1,
  ADD CONSTRAINT "approval_request_required_approvals_check"
    CHECK ("required_approvals" BETWEEN 1 AND 5);

CREATE TABLE "public"."approval_policy" (
  "organization_id" TEXT NOT NULL,
  "required_approvals" SMALLINT NOT NULL DEFAULT 1,
  "updated_by" VARCHAR(255),
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "approval_policy_pkey" PRIMARY KEY ("organization_id"),
  CONSTRAINT "approval_policy_organization_id_fkey"
    FOREIGN KEY ("organization_id")
    REFERENCES "auth"."organization" ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "approval_policy_required_approvals_check"
    CHECK ("required_approvals" BETWEEN 1 AND 5),
  CONSTRAINT "approval_policy_updated_by_check"
    CHECK ("updated_by" IS NULL OR char_length(btrim("updated_by")) BETWEEN 1 AND 255)
);

CREATE TABLE "public"."approval_decision" (
  "id" UUID NOT NULL,
  "approval_request_id" UUID NOT NULL,
  "actor_id" VARCHAR(255) NOT NULL,
  "decision" VARCHAR(16) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "approval_decision_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "approval_decision_request_fkey"
    FOREIGN KEY ("approval_request_id")
    REFERENCES "public"."approval_request" ("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "approval_decision_actor_check"
    CHECK (char_length(btrim("actor_id")) BETWEEN 1 AND 255),
  CONSTRAINT "approval_decision_value_check"
    CHECK ("decision" IN ('approved', 'rejected'))
);

CREATE UNIQUE INDEX "approval_decision_request_actor_key"
  ON "public"."approval_decision" ("approval_request_id", "actor_id");
CREATE INDEX "approval_decision_request_decision_created_idx"
  ON "public"."approval_decision" ("approval_request_id", "decision", "created_at" ASC);
