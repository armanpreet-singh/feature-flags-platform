import assert from "node:assert/strict";
import test from "node:test";

import { loadBetterAuthEnvironment } from "../lib/auth-environment.ts";

const validEnvironment = {
  BETTER_AUTH_SECRET: "local-test-secret-with-at-least-32-characters",
  BETTER_AUTH_URL: "http://127.0.0.1:3000",
  AUTH_DATABASE_URL: "postgresql://feature_flags:local-password@localhost:5432/feature_flags",
  AUTH_JWT_AUDIENCE: "feature-flags-api",
};

test("accepts a valid local Better Auth configuration", () => {
  const config = loadBetterAuthEnvironment(validEnvironment);

  assert.equal(config.baseUrl, "http://127.0.0.1:3000");
  assert.equal(config.jwtAudience, "feature-flags-api");
  assert.equal(config.databaseUrl, validEnvironment.AUTH_DATABASE_URL);
});

test("requires all provider configuration and never echoes values", () => {
  assert.throws(
    () =>
      loadBetterAuthEnvironment({
        BETTER_AUTH_SECRET: "short-secret-value-that-must-not-be-echoed",
      }),
    (error) => {
      assert.match(error.message, /BETTER_AUTH_SECRET/);
      assert.match(error.message, /BETTER_AUTH_URL/);
      assert.match(error.message, /AUTH_DATABASE_URL/);
      assert.match(error.message, /AUTH_JWT_AUDIENCE/);
      assert.equal(
        error.message.includes("short-secret-value-that-must-not-be-echoed"),
        false,
      );
      return true;
    },
  );
});

test("rejects a secret shorter than 32 characters", () => {
  assert.throws(
    () =>
      loadBetterAuthEnvironment({
        ...validEnvironment,
        BETTER_AUTH_SECRET: "too-short",
      }),
    /BETTER_AUTH_SECRET/,
  );
});

test("requires HTTPS for production auth origins", () => {
  assert.throws(
    () =>
      loadBetterAuthEnvironment({
        ...validEnvironment,
        NODE_ENV: "production",
      }),
    /BETTER_AUTH_URL/,
  );

  assert.equal(
    loadBetterAuthEnvironment({
      ...validEnvironment,
      BETTER_AUTH_URL: "https://auth.example.com",
      NODE_ENV: "production",
    }).baseUrl,
    "https://auth.example.com",
  );
});

test("rejects non-PostgreSQL database URLs", () => {
  assert.throws(
    () =>
      loadBetterAuthEnvironment({
        ...validEnvironment,
        AUTH_DATABASE_URL: "mysql://user:password@localhost/database",
      }),
    /AUTH_DATABASE_URL/,
  );
});
