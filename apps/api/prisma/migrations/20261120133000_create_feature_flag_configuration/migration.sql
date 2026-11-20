-- The composite unique key is required as the target of the
-- (environment_id, project_id) foreign key below. The primary key on id
-- alone does not guarantee that a configuration uses an environment from
-- the same project as its feature flag.
ALTER TABLE "public"."environment"
  ADD CONSTRAINT "environment_id_project_id_key"
  UNIQUE ("id", "project_id");

CREATE TABLE "public"."feature_flag" (
  "id" UUID NOT NULL,
  "project_id" UUID NOT NULL,
  "key" VARCHAR(63) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "description" TEXT,
  "archived_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "feature_flag_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "feature_flag_name_non_empty_check"
    CHECK (char_length(btrim("name")) BETWEEN 1 AND 120),
  CONSTRAINT "feature_flag_key_format_check"
    CHECK ("key" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT "feature_flag_project_key_key"
    UNIQUE ("project_id", "key"),
  CONSTRAINT "feature_flag_id_project_id_key"
    UNIQUE ("id", "project_id"),
  CONSTRAINT "feature_flag_project_id_fkey"
    FOREIGN KEY ("project_id")
    REFERENCES "public"."project" ("id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE
);

CREATE INDEX "feature_flag_project_archived_idx"
  ON "public"."feature_flag" ("project_id", "archived_at");

CREATE TABLE "public"."flag_environment_config" (
  "id" UUID NOT NULL,
  "project_id" UUID NOT NULL,
  "flag_id" UUID NOT NULL,
  "environment_id" UUID NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT FALSE,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "flag_environment_config_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "flag_environment_config_flag_environment_key"
    UNIQUE ("flag_id", "environment_id"),
  CONSTRAINT "flag_environment_config_flag_project_fkey"
    FOREIGN KEY ("flag_id", "project_id")
    REFERENCES "public"."feature_flag" ("id", "project_id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE,
  CONSTRAINT "flag_environment_config_environment_project_fkey"
    FOREIGN KEY ("environment_id", "project_id")
    REFERENCES "public"."environment" ("id", "project_id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE
);

CREATE INDEX "flag_environment_config_project_environment_idx"
  ON "public"."flag_environment_config" ("project_id", "environment_id");

CREATE INDEX "flag_environment_config_flag_project_idx"
  ON "public"."flag_environment_config" ("flag_id", "project_id");

CREATE INDEX "flag_environment_config_environment_project_idx"
  ON "public"."flag_environment_config" ("environment_id", "project_id");
