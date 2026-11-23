CREATE TABLE "public"."analytics_daily_rollup" (
  "environment_id" UUID NOT NULL,
  "flag_key" VARCHAR(63) NOT NULL,
  "bucket_date" DATE NOT NULL,
  "evaluation_count" BIGINT NOT NULL DEFAULT 0,
  "enabled_evaluation_count" BIGINT NOT NULL DEFAULT 0,
  "disabled_evaluation_count" BIGINT NOT NULL DEFAULT 0,
  "exposure_count" BIGINT NOT NULL DEFAULT 0,
  "computed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "analytics_daily_rollup_pkey"
    PRIMARY KEY ("environment_id", "flag_key", "bucket_date"),
  CONSTRAINT "analytics_daily_rollup_environment_id_fkey"
    FOREIGN KEY ("environment_id")
    REFERENCES "public"."environment" ("id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE,
  CONSTRAINT "analytics_daily_rollup_flag_key_check"
    CHECK ("flag_key" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT "analytics_daily_rollup_counts_non_negative_check"
    CHECK (
      "evaluation_count" >= 0
      AND "enabled_evaluation_count" >= 0
      AND "disabled_evaluation_count" >= 0
      AND "exposure_count" >= 0
    ),
  CONSTRAINT "analytics_daily_rollup_evaluation_counts_check"
    CHECK ("evaluation_count" = "enabled_evaluation_count" + "disabled_evaluation_count")
);

CREATE INDEX "analytics_daily_rollup_environment_date_idx"
  ON "public"."analytics_daily_rollup" ("environment_id", "bucket_date");
