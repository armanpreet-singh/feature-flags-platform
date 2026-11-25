-- AUDIT-004: durable two-person review for feature-flag environment configuration.
CREATE TABLE "public"."approval_request" (
  "id" UUID NOT NULL,
  "organization_id" TEXT NOT NULL,
  "project_id" UUID NOT NULL,
  "flag_id" UUID NOT NULL,
  "environment_id" UUID NOT NULL,
  "requested_by" VARCHAR(255) NOT NULL,
  "decided_by" VARCHAR(255),
  "status" VARCHAR(16) NOT NULL DEFAULT 'pending',
  "base_config_fingerprint" CHAR(64) NOT NULL,
  "requested_state" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decided_at" TIMESTAMPTZ(6),
  CONSTRAINT "approval_request_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "approval_request_organization_id_fkey"
    FOREIGN KEY ("organization_id")
    REFERENCES "auth"."organization" ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "approval_request_project_organization_fkey"
    FOREIGN KEY ("project_id", "organization_id")
    REFERENCES "public"."project" ("id", "organization_id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "approval_request_flag_project_fkey"
    FOREIGN KEY ("flag_id", "project_id")
    REFERENCES "public"."feature_flag" ("id", "project_id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "approval_request_environment_project_fkey"
    FOREIGN KEY ("environment_id", "project_id")
    REFERENCES "public"."environment" ("id", "project_id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "approval_request_actor_non_empty_check"
    CHECK (
      char_length(btrim("requested_by")) BETWEEN 1 AND 255
      AND ("decided_by" IS NULL OR char_length(btrim("decided_by")) BETWEEN 1 AND 255)
    ),
  CONSTRAINT "approval_request_status_check"
    CHECK ("status" IN ('pending', 'approved', 'rejected')),
  CONSTRAINT "approval_request_two_person_check"
    CHECK ("decided_by" IS NULL OR "decided_by" <> "requested_by"),
  CONSTRAINT "approval_request_decision_state_check"
    CHECK (
      ("status" = 'pending' AND "decided_by" IS NULL AND "decided_at" IS NULL)
      OR ("status" IN ('approved', 'rejected') AND "decided_by" IS NOT NULL AND "decided_at" IS NOT NULL)
    ),
  CONSTRAINT "approval_request_fingerprint_check"
    CHECK ("base_config_fingerprint" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "approval_request_requested_state_object_check"
    CHECK (
      jsonb_typeof("requested_state") = 'object'
      AND jsonb_typeof("requested_state" -> 'enabled') = 'boolean'
      AND jsonb_typeof("requested_state" -> 'rolloutPercentage') = 'number'
      AND ("requested_state" ->> 'rolloutPercentage')::integer BETWEEN 0 AND 100
      AND jsonb_typeof("requested_state" -> 'targeting') = 'object'
    )
);

CREATE INDEX "approval_request_organization_status_created_idx"
  ON "public"."approval_request" ("organization_id", "status", "created_at" DESC, "id" DESC);
CREATE INDEX "approval_request_project_created_idx"
  ON "public"."approval_request" ("organization_id", "project_id", "created_at" DESC, "id" DESC);
CREATE UNIQUE INDEX "approval_request_one_pending_target_key"
  ON "public"."approval_request" ("organization_id", "flag_id", "environment_id")
  WHERE "status" = 'pending';
