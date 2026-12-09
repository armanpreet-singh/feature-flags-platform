import assert from "node:assert/strict";
import test from "node:test";

import { getWebStartHost } from "../lib/web-start-host.mjs";

test("binds development and test stub servers to loopback", () => {
  for (const nodeEnvironment of ["development", "test"]) {
    assert.equal(
      getWebStartHost({
        NODE_ENV: nodeEnvironment,
        BETTER_AUTH_URL: "http://127.0.0.1:3000",
        ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
      }),
      "127.0.0.1",
    );
  }
});

test("binds only explicitly confirmed GitHub Actions production stub to loopback", () => {
  assert.equal(
    getWebStartHost({
      NODE_ENV: "production",
      CI: "true",
      GITHUB_ACTIONS: "true",
      ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
      ORGANIZATION_INVITATION_RESEND_CI_STUB_CONFIRMED: "true",
      BETTER_AUTH_URL: "https://auth.example.test",
    }),
    "127.0.0.1",
  );
  assert.equal(
    getWebStartHost({
      NODE_ENV: "production",
      CI: "true",
      GITHUB_ACTIONS: "false",
      ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
      ORGANIZATION_INVITATION_RESEND_CI_STUB_CONFIRMED: "true",
    }),
    "0.0.0.0",
  );
});

test("binds IPv6 loopback stub origins to the loopback interface", () => {
  for (const nodeEnvironment of ["development", "test"]) {
    assert.equal(
      getWebStartHost({
        NODE_ENV: nodeEnvironment,
        BETTER_AUTH_URL: "http://[::1]:3000",
        ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
      }),
      "127.0.0.1",
    );
  }
  assert.equal(
    getWebStartHost({
      NODE_ENV: "development",
      BETTER_AUTH_URL: "ftp://[::1]:3000",
      ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
    }),
    "0.0.0.0",
  );
});

test("binds real Resend and disabled modes to the hosted interface", () => {
  assert.equal(
    getWebStartHost({
      NODE_ENV: "production",
      ORGANIZATION_INVITATION_EMAIL_MODE: "resend",
    }),
    "0.0.0.0",
  );
  assert.equal(
    getWebStartHost({
      NODE_ENV: "production",
      ORGANIZATION_INVITATION_EMAIL_MODE: "disabled",
    }),
    "0.0.0.0",
  );
});


test("does not bind a network-origin stub configuration to loopback mode", () => {
  assert.equal(
    getWebStartHost({
      NODE_ENV: "development",
      BETTER_AUTH_URL: "https://web.example.test",
      ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
    }),
    "0.0.0.0",
  );
});

test("rejects non-web protocols for loopback stub binding", () => {
  assert.equal(
    getWebStartHost({
      NODE_ENV: "development",
      BETTER_AUTH_URL: "ftp://localhost:3000",
      ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
    }),
    "0.0.0.0",
  );
});

