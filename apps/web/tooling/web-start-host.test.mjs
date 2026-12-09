import assert from "node:assert/strict";
import test from "node:test";

import { getWebStartHost } from "../lib/web-start-host.mjs";

test("binds development and test stub servers to loopback", () => {
  for (const nodeEnvironment of ["development", "test"]) {
    assert.equal(
      getWebStartHost({
        NODE_ENV: nodeEnvironment,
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
