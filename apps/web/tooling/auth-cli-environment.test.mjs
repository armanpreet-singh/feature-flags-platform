import assert from "node:assert/strict";
import test from "node:test";

import { resolveAuthCliEnvironment } from "./auth-cli-environment.mjs";

test("Better Auth CLI prefers the direct connection for schema operations", () => {
  const runtimeUrl = "postgresql://user:secret@ep-example-pooler.region.aws.neon.tech/app";
  const directUrl = "postgresql://user:secret@ep-example.region.aws.neon.tech/app";
  const environment = resolveAuthCliEnvironment({
    AUTH_DATABASE_URL: runtimeUrl,
    AUTH_DATABASE_URL_DIRECT: directUrl,
    OTHER_SETTING: "preserved",
  });
  assert.equal(environment.AUTH_DATABASE_URL, directUrl);
  assert.equal(environment.AUTH_DATABASE_URL_DIRECT, directUrl);
  assert.equal(environment.OTHER_SETTING, "preserved");
});

test("Better Auth CLI falls back to AUTH_DATABASE_URL for local PostgreSQL", () => {
  const localUrl = "postgresql://user:secret@127.0.0.1:5432/app";
  const environment = resolveAuthCliEnvironment({ AUTH_DATABASE_URL: localUrl });
  assert.equal(environment.AUTH_DATABASE_URL, localUrl);
});

test("Better Auth CLI requires at least one database URL", () => {
  assert.throws(
    () => resolveAuthCliEnvironment({}),
    /AUTH_DATABASE_URL_DIRECT or AUTH_DATABASE_URL must be set/,
  );
});
