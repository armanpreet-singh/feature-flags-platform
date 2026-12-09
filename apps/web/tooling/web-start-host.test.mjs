import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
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
      GITHUB_RUN_ID: "123456",
      GITHUB_WORKFLOW: "CI",
      GITHUB_JOB: "verify",
      RUNNER_NAME: "GitHub Actions 1",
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
  assert.ok(startWebSource.includes("realpathSync("));
  assert.ok(startWebSource.includes("createRequire(nextPackagePath)"));
  assert.ok(startWebSource.includes('requireNext("@next/env")'));
  assert.ok(
    startWebSource.indexOf("loadEnvConfig(") < startWebSource.indexOf("getWebStartHost("),
    "Environment files must load before the wrapper chooses the bind host",
  );
  assert.match(startWebSource, /--hostname", host/);
  assert.match(startWebSource, /FEATURE_FLAGS_WEB_START_WRAPPER_CONFIRMED: "true"/);
});

test("safe start wrapper rejects unknown commands instead of silently defaulting to production start", () => {
  const startWebPath = new URL("./start-web.mjs", import.meta.url);
  const invalid = spawnSync(process.execPath, [startWebPath.pathname, "deev"], {
    encoding: "utf8",
    env: {
      ...process.env,
      FEATURE_FLAGS_WEB_START_DRY_RUN: "true",
    },
  });
  assert.equal(invalid.status, 2);
  assert.equal(invalid.stdout, "");
  assert.match(invalid.stderr, /Usage: node tooling\\/start-web\\.mjs/);
});

test("safe start wrapper refuses network stub before spawn and dry-runs CI stub on loopback", () => {
  const startWebPath = new URL("./start-web.mjs", import.meta.url);
  const rejected = spawnSync(
    process.execPath,
    [startWebPath.pathname, "dev"],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "development",
        BETTER_AUTH_URL: "https://web.example.test",
        ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
        FEATURE_FLAGS_WEB_START_DRY_RUN: "true",
      },
    },
  );
  assert.equal(rejected.status, 1);
  assert.equal(rejected.stdout, "");
  assert.match(rejected.stderr, /Refusing to start stub invitation delivery/);

  const hostedDryRun = spawnSync(
    process.execPath,
    [startWebPath.pathname],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "production",
        FEATURE_FLAGS_WEB_START_DRY_RUN: "true",
        ORGANIZATION_INVITATION_EMAIL_MODE: "disabled",
      },
    },
  );
  assert.equal(hostedDryRun.status, 1);
  assert.equal(hostedDryRun.stdout, "");
  assert.match(hostedDryRun.stderr, /Refusing to run the web-start dry run/);

  const ci = spawnSync(
    process.execPath,
    [startWebPath.pathname],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "production",
        CI: "true",
        GITHUB_ACTIONS: "true",
        FEATURE_FLAGS_WEB_START_WRAPPER_CONFIRMED: "true",
        GITHUB_RUN_ID: "123456",
        GITHUB_WORKFLOW: "CI",
        GITHUB_JOB: "verify",
        RUNNER_NAME: "GitHub Actions 1",
        ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
        ORGANIZATION_INVITATION_RESEND_CI_STUB_CONFIRMED: "true",
        BETTER_AUTH_URL: "https://auth.example.test",
        FEATURE_FLAGS_WEB_START_DRY_RUN: "true",
      },
    },
  );
  assert.equal(ci.status, 0, ci.stderr);
  const invocation = JSON.parse(ci.stdout);
  assert.equal(invocation.host, "127.0.0.1");
  assert.equal(invocation.stubMode, true);
  assert.equal(invocation.loopbackBound, true);
  assert.equal(invocation.wrapperConfirmed, true);
  assert.deepEqual(invocation.args.slice(-4), [
    "--hostname",
    "127.0.0.1",
    "--port",
    "3000",
  ]);
});
