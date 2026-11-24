-- EXP-003 extends the existing canonical, environment-scoped analytics event table.
ALTER TABLE "public"."experiment_variant"
  ADD CONSTRAINT "experiment_variant_id_experiment_id_key"
    UNIQUE ("id", "experiment_id");

ALTER TABLE "public"."analytics_event"
  ADD COLUMN "experiment_id" UUID,
  ADD COLUMN "experiment_variant_id" UUID,
  ADD COLUMN "source_exposure_event_id" UUID,
  ADD COLUMN "conversion_key" VARCHAR(63);

ALTER TABLE "public"."analytics_event"
  DROP CONSTRAINT "analytics_event_type_check",
  ADD CONSTRAINT "analytics_event_type_check"
    CHECK ("event_type" IN (
      'feature_flag.evaluated',
      'feature_flag.exposed',
      'experiment.exposed',
      'experiment.converted'
    )),
  DROP CONSTRAINT "analytics_event_source_shape_check",
  ADD CONSTRAINT "analytics_event_experiment_id_fkey"
    FOREIGN KEY ("experiment_id")
    REFERENCES "public"."experiment" ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "analytics_event_experiment_variant_fkey"
    FOREIGN KEY ("experiment_variant_id", "experiment_id")
    REFERENCES "public"."experiment_variant" ("id", "experiment_id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "analytics_event_experiment_conversion_key_check"
    CHECK ("conversion_key" IS NULL OR "conversion_key" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  ADD CONSTRAINT "analytics_event_source_shape_check"
    CHECK (
      ("event_type" = 'feature_flag.evaluated'
        AND "source_evaluation_event_id" IS NULL
        AND "source_exposure_event_id" IS NULL
        AND "experiment_id" IS NULL
        AND "experiment_variant_id" IS NULL
        AND "conversion_key" IS NULL)
      OR
      ("event_type" = 'feature_flag.exposed'
        AND "source_evaluation_event_id" IS NOT NULL
        AND "source_exposure_event_id" IS NULL
        AND "experiment_id" IS NULL
        AND "experiment_variant_id" IS NULL
        AND "conversion_key" IS NULL)
      OR
      ("event_type" = 'experiment.exposed'
        AND "source_evaluation_event_id" IS NOT NULL
        AND "source_exposure_event_id" IS NULL
        AND "experiment_id" IS NOT NULL
        AND "experiment_variant_id" IS NOT NULL
        AND "conversion_key" IS NULL)
      OR
      ("event_type" = 'experiment.converted'
        AND "source_evaluation_event_id" IS NULL
        AND "source_exposure_event_id" IS NOT NULL
        AND "experiment_id" IS NOT NULL
        AND "experiment_variant_id" IS NOT NULL
        AND "conversion_key" IS NOT NULL)
    ),
  ADD CONSTRAINT "analytics_event_source_exposure_not_self_check"
    CHECK ("source_exposure_event_id" IS NULL OR "source_exposure_event_id" <> "event_id");

CREATE INDEX "analytics_event_environment_experiment_occurred_idx"
  ON "public"."analytics_event" ("environment_id", "experiment_id", "occurred_at");
CREATE INDEX "analytics_event_experiment_variant_type_occurred_idx"
  ON "public"."analytics_event"
  ("environment_id", "experiment_id", "experiment_variant_id", "event_type", "occurred_at");
CREATE INDEX "analytics_event_source_exposure_idx"
  ON "public"."analytics_event" ("environment_id", "source_exposure_event_id");

ALTER TABLE "public"."analytics_event"
  ADD CONSTRAINT "analytics_event_source_exposure_fkey"
    FOREIGN KEY ("environment_id", "source_exposure_event_id")
    REFERENCES "public"."analytics_event" ("environment_id", "event_id")
    ON DELETE RESTRICT ON UPDATE CASCADE
    DEFERRABLE INITIALLY DEFERRED;
