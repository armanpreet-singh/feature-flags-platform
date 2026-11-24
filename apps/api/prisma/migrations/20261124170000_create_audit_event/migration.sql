-- AUDIT-001 defines the durable audit envelope and actor identity.
-- AUDIT-002 will add the transactional write path for sensitive mutations.

ALTER TABLE "public"."project"
  ADD CONSTRAINT "project_id_organization_id_key"
  UNIQUE ("id", "organization_id");

CREATE TABLE "public"."audit_event" (
  "id" UUID NOT NULL,
  "organization_id" TEXT NOT NULL,
  "project_id" UUID,
  "environment_id" UUID,
  "actor_type" VARCHAR(16) NOT NULL,
  "actor_id" VARCHAR(255) NOT NULL,
  "action" VARCHAR(96) NOT NULL,
  "resource_type" VARCHAR(64) NOT NULL,
  "resource_id" VARCHAR(255) NOT NULL,
  "request_id" VARCHAR(128),
  "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "before_state" JSONB,
  "after_state" JSONB,
  "metadata" JSONB NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT "audit_event_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "audit_event_organization_id_fkey"
    FOREIGN KEY ("organization_id")
    REFERENCES "auth"."organization" ("id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE,
  CONSTRAINT "audit_event_project_organization_fkey"
    FOREIGN KEY ("project_id", "organization_id")
    REFERENCES "public"."project" ("id", "organization_id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE,
  CONSTRAINT "audit_event_environment_project_fkey"
    FOREIGN KEY ("environment_id", "project_id")
    REFERENCES "public"."environment" ("id", "project_id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE,
  CONSTRAINT "audit_event_environment_requires_project_check"
    CHECK ("environment_id" IS NULL OR "project_id" IS NOT NULL),
  CONSTRAINT "audit_event_actor_type_check"
    CHECK ("actor_type" IN ('user', 'service')),
  CONSTRAINT "audit_event_actor_id_non_empty_check"
    CHECK (char_length(btrim("actor_id")) BETWEEN 1 AND 255),
  CONSTRAINT "audit_event_action_format_check"
    CHECK ("action" ~ '^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$'),
  CONSTRAINT "audit_event_resource_type_format_check"
    CHECK ("resource_type" ~ '^[a-z][a-z0-9_]*$'),
  CONSTRAINT "audit_event_resource_id_non_empty_check"
    CHECK (char_length(btrim("resource_id")) BETWEEN 1 AND 255),
  CONSTRAINT "audit_event_request_id_non_empty_check"
    CHECK ("request_id" IS NULL OR char_length(btrim("request_id")) BETWEEN 1 AND 128),
  CONSTRAINT "audit_event_before_state_object_check"
    CHECK ("before_state" IS NULL OR jsonb_typeof("before_state") = 'object'),
  CONSTRAINT "audit_event_after_state_object_check"
    CHECK ("after_state" IS NULL OR jsonb_typeof("after_state") = 'object'),
  CONSTRAINT "audit_event_metadata_object_check"
    CHECK (jsonb_typeof("metadata") = 'object')
);

CREATE INDEX "audit_event_organization_occurred_idx"
  ON "public"."audit_event" ("organization_id", "occurred_at" DESC, "id" DESC);
CREATE INDEX "audit_event_project_occurred_idx"
  ON "public"."audit_event" ("organization_id", "project_id", "occurred_at" DESC, "id" DESC);
CREATE INDEX "audit_event_resource_occurred_idx"
  ON "public"."audit_event" ("resource_type", "resource_id", "occurred_at" DESC);
CREATE INDEX "audit_event_actor_occurred_idx"
  ON "public"."audit_event" ("actor_type", "actor_id", "occurred_at" DESC);
