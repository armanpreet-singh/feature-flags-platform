CREATE TABLE "public"."environment" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "key" VARCHAR(63) NOT NULL,
    "description" TEXT,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "environment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "environment_name_non_empty_check"
      CHECK (char_length(btrim("name")) BETWEEN 1 AND 120),
    CONSTRAINT "environment_key_format_check"
      CHECK ("key" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    CONSTRAINT "environment_project_key_key"
      UNIQUE ("project_id", "key"),
    CONSTRAINT "environment_project_id_fkey"
      FOREIGN KEY ("project_id")
      REFERENCES "public"."project"("id")
      ON DELETE RESTRICT
      ON UPDATE CASCADE
);

CREATE INDEX "environment_project_archived_idx"
  ON "public"."environment" ("project_id", "archived_at");
