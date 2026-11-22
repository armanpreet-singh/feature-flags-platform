ALTER TABLE "public"."flag_environment_config"
  ADD COLUMN "targeting" JSONB NOT NULL
    DEFAULT '{"rules":[],"segments":[]}'::jsonb,
  ADD CONSTRAINT "flag_environment_config_targeting_shape_check"
    CHECK (
      jsonb_typeof("targeting") = 'object'
      AND jsonb_typeof("targeting" -> 'rules') = 'array'
      AND jsonb_typeof("targeting" -> 'segments') = 'array'
    );
