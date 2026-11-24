ALTER TABLE "public"."experiment_variant"
  ADD COLUMN "allocation_weight" SMALLINT NOT NULL DEFAULT 0,
  ADD CONSTRAINT "experiment_variant_allocation_weight_check"
    CHECK ("allocation_weight" BETWEEN 0 AND 10000);
