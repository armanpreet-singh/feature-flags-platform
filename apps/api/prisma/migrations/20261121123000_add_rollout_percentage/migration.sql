ALTER TABLE "public"."flag_environment_config"
  ADD COLUMN "rollout_percentage" SMALLINT NOT NULL DEFAULT 100,
  ADD CONSTRAINT "flag_environment_config_rollout_percentage_check"
    CHECK ("rollout_percentage" BETWEEN 0 AND 100);
