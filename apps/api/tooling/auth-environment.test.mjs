import assert from "node:assert/strict";
import test from "node:test";

import { loadEnvironment } from "../src/config/environment.ts";

const validAuthEnvironment = {
  DATABASE_URL:
    "postgresql://feature_flags:ci-only@127.0.0.1:5432/feature_flags?schema=public",
  AUTH_JWKS_URL: "http://127.0.0.1:3000/api/auth/jwks",
  AUTH_JWT_ISSUER: "http://127.0.0.1:3000",
  AUTH_JWT_AUDIENCE: "feature-flags-api",
};

test("accepts the configured database and Better Auth issuer, audience and JWKS endpoint", () => {
  const environment = loadEnvironment(validAuthEnvironment);

  assert.equal(environment.port, 4000);
  assert.equal(environment.logLevel, "info");
  assert.equal(environment.databaseUrl, validAuthEnvironment.DATABASE_URL);
  assert.equal(environment.authJwksUrl, validAuthEnvironment.AUTH_JWKS_URL);
  assert.equal(environment.authJwtIssuer, validAuthEnvironment.AUTH_JWT_ISSUER);
  assert.equal(environment.authJwtAudience, validAuthEnvironment.AUTH_JWT_AUDIENCE);
});

test("accepts an explicit valid port", () => {
  assert.equal(
    loadEnvironment({ ...validAuthEnvironment, PORT: "4321" }).port,
    4321,
  );
});

test("requires database and JWT configuration without echoing supplied values", () => {
  assert.throws(
    () =>
      loadEnvironment({
        DATABASE_URL:
          "postgresql://sensitive-user:sensitive-password@db.example.test",
        AUTH_JWKS_URL: "https://secret-host.example/api/auth/jwks",
      }),
    (error) => {
      assert.match(error.message, /DATABASE_URL/);
      assert.match(error.message, /AUTH_JWKS_URL/);
      assert.match(error.message, /AUTH_JWT_ISSUER/);
      assert.match(error.message, /AUTH_JWT_AUDIENCE/);
      assert.equal(error.message.includes("secret-host.example"), false);
      assert.equal(error.message.includes("sensitive-password"), false);
      return true;
    },
  );
});

test("requires a PostgreSQL DATABASE_URL", () => {
  for (const DATABASE_URL of [
    undefined,
    "https://database.example.test",
    "postgresql://localhost",
    "not-a-url",
  ]) {
    assert.throws(
      () => loadEnvironment({ ...validAuthEnvironment, DATABASE_URL }),
      /DATABASE_URL/,
    );
  }
});

test("requires the Better Auth JWKS path and matching issuer origin", () => {
  assert.throws(
    () =>
      loadEnvironment({
        ...validAuthEnvironment,
        AUTH_JWKS_URL: "http://127.0.0.1:3000/other/jwks",
      }),
    /AUTH_JWKS_URL/,
  );

  assert.throws(
    () =>
      loadEnvironment({
        ...validAuthEnvironment,
        AUTH_JWT_ISSUER: "http://other-host:3000",
      }),
    /AUTH_JWT_ISSUER/,
  );
});

test("derives the JWKS URL from the HTTPS issuer when no explicit URL is configured", () => {
  const environment = loadEnvironment({
    ...validAuthEnvironment,
    AUTH_JWKS_URL: undefined,
    AUTH_JWT_ISSUER: "https://auth.example.com",
    NODE_ENV: "production",
  });

  assert.equal(
    environment.authJwksUrl,
    "https://auth.example.com/api/auth/jwks",
  );
});

test("requires HTTPS for issuer and JWKS URL in production", () => {
  assert.throws(
    () =>
      loadEnvironment({
        ...validAuthEnvironment,
        NODE_ENV: "production",
      }),
    /AUTH_JWKS_URL/,
  );

  assert.doesNotThrow(() =>
    loadEnvironment({
      ...validAuthEnvironment,
      AUTH_JWKS_URL: "https://auth.example.com/api/auth/jwks",
      AUTH_JWT_ISSUER: "https://auth.example.com",
      NODE_ENV: "production",
    }),
  );
});

test("rejects invalid ports", () => {
  assert.throws(
    () => loadEnvironment({ ...validAuthEnvironment, PORT: "not-a-port" }),
    /PORT/,
  );
});


test("accepts an optional dedicated analytics subject HMAC secret", () => {
  const secret = "analytics-subject-hmac-secret-for-ci-only-0001";
  assert.equal(
    loadEnvironment({
      ...validAuthEnvironment,
      ANALYTICS_SUBJECT_HMAC_SECRET: secret,
    }).analyticsSubjectHmacSecret,
    secret,
  );
  assert.equal(
    loadEnvironment(validAuthEnvironment).analyticsSubjectHmacSecret,
    undefined,
  );
});

test("rejects a short analytics HMAC secret without echoing its value", () => {
  const secret = "too-short-secret";
  assert.throws(
    () =>
      loadEnvironment({
        ...validAuthEnvironment,
        ANALYTICS_SUBJECT_HMAC_SECRET: secret,
      }),
    (error) => {
      assert.match(error.message, /ANALYTICS_SUBJECT_HMAC_SECRET/);
      assert.equal(error.message.includes(secret), false);
      return true;
    },
  );
});


test("accepts each supported API log level", () => {
  for (const API_LOG_LEVEL of [
    "fatal",
    "error",
    "warn",
    "info",
    "debug",
    "trace",
    "silent",
  ]) {
    assert.equal(
      loadEnvironment({ ...validAuthEnvironment, API_LOG_LEVEL }).logLevel,
      API_LOG_LEVEL,
    );
  }
});

test("rejects an unsupported API log level without echoing its value", () => {
  const invalidLevel = "trace-every-secret";
  assert.throws(
    () =>
      loadEnvironment({
        ...validAuthEnvironment,
        API_LOG_LEVEL: invalidLevel,
      }),
    (error) => {
      assert.match(error.message, /API_LOG_LEVEL/);
      assert.equal(error.message.includes(invalidLevel), false);
      return true;
    },
  );
});


test("API metrics are disabled by default", () => {
  const environment = loadEnvironment(validAuthEnvironment);
  assert.equal(environment.apiMetricsEnabled, false);
  assert.equal(environment.apiMetricsToken, undefined);
});

test("API metrics require a bounded bearer token when enabled", () => {
  assert.throws(
    () =>
      loadEnvironment({
        ...validAuthEnvironment,
        API_METRICS_ENABLED: "true",
      }),
    (error) => {
      assert.match(error.message, /API_METRICS_TOKEN/);
      return true;
    },
  );

  const token = "ci-only-metrics-token-with-at-least-32-chars";
  const environment = loadEnvironment({
    ...validAuthEnvironment,
    API_METRICS_ENABLED: "true",
    API_METRICS_TOKEN: token,
  });
  assert.equal(environment.apiMetricsEnabled, true);
  assert.equal(environment.apiMetricsToken, token);
});

test("rejects malformed metrics flags and short tokens without echoing values", () => {
  const invalidFlag = "true-and-secret";
  assert.throws(
    () =>
      loadEnvironment({
        ...validAuthEnvironment,
        API_METRICS_ENABLED: invalidFlag,
      }),
    (error) => {
      assert.match(error.message, /API_METRICS_ENABLED/);
      assert.equal(error.message.includes(invalidFlag), false);
      return true;
    },
  );

  const shortToken = "do-not-echo";
  assert.throws(
    () =>
      loadEnvironment({
        ...validAuthEnvironment,
        API_METRICS_ENABLED: "true",
        API_METRICS_TOKEN: shortToken,
      }),
    (error) => {
      assert.match(error.message, /API_METRICS_TOKEN/);
      assert.equal(error.message.includes(shortToken), false);
      return true;
    },
  );
});
