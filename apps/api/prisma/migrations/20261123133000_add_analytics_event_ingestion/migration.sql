CREATE TABLE "public"."analytics_event" (
  "id" UUID NOT NULL,
  "environment_id" UUID NOT NULL,
  "event_id" UUID NOT NULL,
  "schema_version" SMALLINT NOT NULL,
  "event_type" VARCHAR(64) NOT NULL,
  "flag_key" VARCHAR(63) NOT NULL,
  "occurred_at" TIMESTAMPTZ(3) NOT NULL,
  "subject_id" VARCHAR(64),
  "source_evaluation_event_id" UUID,
  "payload" JSONB NOT NULL,
  "ingested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "analytics_event_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "analytics_event_environment_event_key"
    UNIQUE ("environment_id", "event_id"),
  CONSTRAINT "analytics_event_environment_id_fkey"
    FOREIGN KEY ("environment_id")
    REFERENCES "public"."environment" ("id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE,
  CONSTRAINT "analytics_event_schema_version_check"
    CHECK ("schema_version" = 1),
  CONSTRAINT "analytics_event_type_check"
    CHECK ("event_type" IN ('feature_flag.evaluated', 'feature_flag.exposed')),
  CONSTRAINT "analytics_event_flag_key_check"
    CHECK ("flag_key" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT "analytics_event_subject_id_check"
    CHECK ("subject_id" IS NULL OR "subject_id" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "analytics_event_payload_object_check"
    CHECK (jsonb_typeof("payload") = 'object'),
  CONSTRAINT "analytics_event_source_shape_check"
    CHECK (
      ("event_type" = 'feature_flag.evaluated' AND "source_evaluation_event_id" IS NULL)
      OR
      ("event_type" = 'feature_flag.exposed' AND "source_evaluation_event_id" IS NOT NULL)
    ),
  CONSTRAINT "analytics_event_source_not_self_check"
    CHECK ("source_evaluation_event_id" IS NULL OR "source_evaluation_event_id" <> "event_id")
);

CREATE INDEX "analytics_event_environment_occurred_idx"
  ON "public"."analytics_event" ("environment_id", "occurred_at");

CREATE INDEX "analytics_event_environment_flag_occurred_idx"
  ON "public"."analytics_event" ("environment_id", "flag_key", "occurred_at");

CREATE INDEX "analytics_event_environment_type_occurred_idx"
  ON "public"."analytics_event" ("environment_id", "event_type", "occurred_at");

CREATE INDEX "analytics_event_source_evaluation_idx"
  ON "public"."analytics_event" ("environment_id", "source_evaluation_event_id");
