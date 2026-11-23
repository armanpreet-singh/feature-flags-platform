CREATE TABLE "public"."experiment" (
  "id" UUID NOT NULL,
  "project_id" UUID NOT NULL,
  "flag_id" UUID NOT NULL,
  "key" VARCHAR(63) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "description" TEXT,
  "status" VARCHAR(16) NOT NULL DEFAULT 'draft',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "experiment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "experiment_project_key_key" UNIQUE ("project_id", "key"),
  CONSTRAINT "experiment_key_format_check"
    CHECK ("key" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT "experiment_name_non_empty_check"
    CHECK (char_length(btrim("name")) BETWEEN 1 AND 120),
  CONSTRAINT "experiment_status_check"
    CHECK ("status" IN ('draft', 'running', 'paused', 'completed', 'archived')),
  CONSTRAINT "experiment_project_id_fkey"
    FOREIGN KEY ("project_id")
    REFERENCES "public"."project" ("id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE,
  CONSTRAINT "experiment_flag_project_fkey"
    FOREIGN KEY ("flag_id", "project_id")
    REFERENCES "public"."feature_flag" ("id", "project_id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE
);

CREATE INDEX "experiment_project_status_idx"
  ON "public"."experiment" ("project_id", "status");

CREATE INDEX "experiment_flag_project_idx"
  ON "public"."experiment" ("flag_id", "project_id");

CREATE TABLE "public"."experiment_variant" (
  "id" UUID NOT NULL,
  "experiment_id" UUID NOT NULL,
  "key" VARCHAR(63) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "description" TEXT,
  "payload" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "is_control" BOOLEAN NOT NULL DEFAULT FALSE,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "experiment_variant_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "experiment_variant_experiment_key_key"
    UNIQUE ("experiment_id", "key"),
  CONSTRAINT "experiment_variant_key_format_check"
    CHECK ("key" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT "experiment_variant_name_non_empty_check"
    CHECK (char_length(btrim("name")) BETWEEN 1 AND 120),
  CONSTRAINT "experiment_variant_payload_object_check"
    CHECK (jsonb_typeof("payload") = 'object'),
  CONSTRAINT "experiment_variant_experiment_id_fkey"
    FOREIGN KEY ("experiment_id")
    REFERENCES "public"."experiment" ("id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE
);

CREATE INDEX "experiment_variant_experiment_control_idx"
  ON "public"."experiment_variant" ("experiment_id", "is_control");

-- A draft experiment may temporarily have no control while variants are being
-- defined, but it cannot contain two control arms.
CREATE UNIQUE INDEX "experiment_variant_one_control_per_experiment_key"
  ON "public"."experiment_variant" ("experiment_id")
  WHERE "is_control";
