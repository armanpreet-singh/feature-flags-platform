CREATE TABLE "public"."evaluation_credential" (
  "id" UUID NOT NULL,
  "environment_id" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "token_hash" VARCHAR(64) NOT NULL,
  "revoked_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "evaluation_credential_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "evaluation_credential_name_non_empty_check"
    CHECK (char_length(btrim("name")) BETWEEN 1 AND 120),
  CONSTRAINT "evaluation_credential_token_hash_check"
    CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "evaluation_credential_token_hash_key"
    UNIQUE ("token_hash"),
  CONSTRAINT "evaluation_credential_environment_id_fkey"
    FOREIGN KEY ("environment_id")
    REFERENCES "public"."environment" ("id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE
);

CREATE INDEX "evaluation_credential_environment_revoked_idx"
  ON "public"."evaluation_credential" ("environment_id", "revoked_at");
