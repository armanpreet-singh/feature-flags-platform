import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { getWebStartHost } from "../lib/web-start-host.mjs";

const packageManifest = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);
const startWebSource = await readFile(new URL("./start-web.mjs", import.meta.url), "utf8");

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
  assert.throws(
    () => getWebStartHost({
      NODE_ENV: "production",
      CI: "true",
      GITHUB_ACTIONS: "false",
      ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
      ORGANIZATION_INVITATION_RESEND_CI_STUB_CONFIRMED: "true",
    }),
    /loopback/,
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
      "::1",
    );
  }
  assert.throws(
    () => getWebStartHost({
      NODE_ENV: "development",
      BETTER_AUTH_URL: "ftp://[::1]:3000",
      ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
    }),
    /loopback/,
  );
  assert.equal(
    getWebStartHost({
      NODE_ENV: "development",
      BETTER_AUTH_URL: "http://127.0.0.2:3000",
      ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
    }),
    "127.0.0.2",
  );
});

test("keeps non-stub development servers loopback-bound by default", () => {
  for (const mode of ["disabled", "resend"]) {
    assert.equal(
      getWebStartHost({
        NODE_ENV: "development",
        BETTER_AUTH_URL: "https://dev.example.test",
        ORGANIZATION_INVITATION_EMAIL_MODE: mode,
      }),
      "127.0.0.1",
    );
  }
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
  assert.throws(
    () => getWebStartHost({
      NODE_ENV: "development",
      BETTER_AUTH_URL: "https://web.example.test",
      ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
    }),
    /loopback/,
  );
});

test("rejects non-web protocols for loopback stub binding", () => {
  assert.throws(
    () => getWebStartHost({
      NODE_ENV: "development",
      BETTER_AUTH_URL: "ftp://localhost:3000",
      ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
    }),
    /loopback/,
  );
});


test("routes both supported Next.js scripts through the safe host wrapper", () => {
  assert.equal(packageManifest.scripts.dev, "node ./tooling/start-web.mjs dev");
  assert.equal(packageManifest.scripts.start, "node ./tooling/start-web.mjs");
  assert.match(startWebSource, /command === "dev" \? "development" : process\.env\.NODE_ENV/);
  assert.match(startWebSource, /loadEnvConfig\(process\.cwd\(\), command === "dev"\)/);
  assert.match(startWebSource, /createRequire\(new URL\("\.\.\/node_modules\/next\/package\.json"/);
  assert.match(startWebSource, /requireNext\("@next\\/env"\)/);
  assert.ok(
    startWebSource.indexOf("loadEnvConfig(") < startWebSource.indexOf("getWebStartHost("),
    "Environment files must load before the wrapper chooses the bind host",
  );
  assert.match(startWebSource, /--hostname", host/);
});