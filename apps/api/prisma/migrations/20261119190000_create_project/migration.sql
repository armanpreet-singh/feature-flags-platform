CREATE TABLE "public"."project" (
    "id" UUID NOT NULL,
    "organization_id" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "slug" VARCHAR(63) NOT NULL,
    "description" TEXT,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "project_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "project_name_non_empty_check"
      CHECK (char_length(btrim("name")) BETWEEN 1 AND 120),
    CONSTRAINT "project_slug_format_check"
      CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    CONSTRAINT "project_organization_slug_key"
      UNIQUE ("organization_id", "slug"),
    CONSTRAINT "project_organization_id_fkey"
      FOREIGN KEY ("organization_id")
      REFERENCES "auth"."organization"("id")
      ON DELETE RESTRICT
      ON UPDATE CASCADE
);

CREATE INDEX "project_organization_archived_idx"
  ON "public"."project" ("organization_id", "archived_at");
