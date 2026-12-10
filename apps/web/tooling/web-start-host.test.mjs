import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { getWebStartHost, isLoopbackWebServerInvocation } from "../lib/web-start-host.mjs";

const packageManifest = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);
const startWebSource = await readFile(new URL("./start-web.mjs", import.meta.url), "utf8");

test("recognizes only an explicit effective loopback Next.js hostname argument", () => {
  assert.equal(isLoopbackWebServerInvocation([
    "node", "/workspace/apps/web/node_modules/next/dist/bin/next", "dev",
    "--hostname", "127.0.0.1", "--port", "4317",
  ]), true);
  assert.equal(isLoopbackWebServerInvocation([
    "node", "next", "dev", "--hostname=::1",
  ]), true);
  assert.equal(isLoopbackWebServerInvocation([
    "node", "next", "dev", "-H", "localhost",
  ]), true);
  assert.equal(isLoopbackWebServerInvocation([
    "node", "next", "dev", "--hostname", "127.0.0.1", "--hostname", "0.0.0.0",
  ]), false, "the last hostname option determines the actual bind target");
  assert.equal(isLoopbackWebServerInvocation([
    "node", "next", "dev", "--hostname", "0.0.0.0",
  ]), false);
  assert.equal(isLoopbackWebServerInvocation([
    "node", "next", "dev",
  ]), false, "Next's implicit network bind must not be treated as loopback");
});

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

test("rejects production stub binding even with spoofed CI environment flags", () => {
  assert.throws(
    () => getWebStartHost({
      NODE_ENV: "production",
      CI: "true",
      GITHUB_ACTIONS: "true",
      GITHUB_RUN_ID: "123456",
      GITHUB_WORKFLOW: "CI",
      GITHUB_JOB: "verify",
      RUNNER_NAME: "GitHub Actions 1",
      FEATURE_FLAGS_WEB_START_WRAPPER_CONFIRMED: "true",
      ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
      ORGANIZATION_INVITATION_RESEND_CI_STUB_CONFIRMED: "true",
      BETTER_AUTH_URL: "https://auth.example.test",
    }),
    /development\/test/,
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
  assert.match(startWebSource, /loadEnvConfig\(webRoot, command === "dev"\)/);
  assert.ok(startWebSource.includes("realpathSync("));
  assert.ok(startWebSource.includes("createRequire(nextPackagePath)"));
  assert.ok(startWebSource.includes('requireNext("@next/env")'));
  assert.match(startWebSource, /const webRoot = fileURLToPath\(new URL\("\.\.\/", import\.meta\.url\)\)/);
  assert.match(startWebSource, /cwd: webRoot/);
  assert.ok(
    startWebSource.indexOf("loadEnvConfig(") < startWebSource.indexOf("getWebStartHost("),
    "Environment files must load before the wrapper chooses the bind host",
  );
  assert.match(startWebSource, /--hostname", host/);
  assert.match(startWebSource, /getLoopbackWebHost\(process\.env\.BETTER_AUTH_URL\) === host/);
  assert.match(startWebSource, /FEATURE_FLAGS_WEB_START_WRAPPER_CONFIRMED: wrapperConfirmed \? "true" : "false"/);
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
  assert.match(invalid.stderr, /Usage: node tooling\/start-web\.mjs/);
});

test("safe start wrapper rejects production stubs before spawn, resolves its app root, and reports the actual marker", () => {
  const startWebPath = new URL("./start-web.mjs", import.meta.url);
  const workspaceRoot = fileURLToPath(new URL("../../../", import.meta.url));

  const rejectedDevelopment = spawnSync(
    process.execPath,
    [startWebPath.pathname, "dev"],
    {
      cwd: workspaceRoot,
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "development",
        BETTER_AUTH_URL: "https://web.example.test",
        ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
      },
    },
  );
  assert.equal(rejectedDevelopment.status, 1);
  assert.equal(rejectedDevelopment.stdout, "");
  assert.match(rejectedDevelopment.stderr, /Refusing to start stub invitation delivery/);

  const rejectedProductionStub = spawnSync(
    process.execPath,
    [startWebPath.pathname],
    {
      cwd: workspaceRoot,
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "production",
        CI: "true",
        GITHUB_ACTIONS: "true",
        GITHUB_RUN_ID: "123456",
        GITHUB_WORKFLOW: "CI",
        GITHUB_JOB: "verify",
        RUNNER_NAME: "GitHub Actions 1",
        FEATURE_FLAGS_WEB_START_WRAPPER_CONFIRMED: "true",
        ORGANIZATION_INVITATION_RESEND_CI_STUB_CONFIRMED: "true",
        BETTER_AUTH_URL: "https://auth.example.test",
        ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
      },
    },
  );
  assert.equal(rejectedProductionStub.status, 1);
  assert.equal(rejectedProductionStub.stdout, "");
  assert.match(rejectedProductionStub.stderr, /development\/test/);

  const hostedDryRun = spawnSync(
    process.execPath,
    [startWebPath.pathname],
    {
      cwd: workspaceRoot,
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "development",
        CI: "true",
        GITHUB_ACTIONS: "true",
        GITHUB_RUN_ID: "123456",
        GITHUB_WORKFLOW: "CI",
        GITHUB_JOB: "verify",
        RUNNER_NAME: "GitHub Actions 1",
        BETTER_AUTH_URL: "http://127.0.0.1:3000",
        FEATURE_FLAGS_WEB_START_DRY_RUN: "true",
        ORGANIZATION_INVITATION_EMAIL_MODE: "disabled",
      },
    },
  );
  assert.equal(hostedDryRun.status, 0, hostedDryRun.stderr);
  const hostedInvocation = JSON.parse(hostedDryRun.stdout);
  assert.equal(hostedInvocation.host, "127.0.0.1");
  assert.equal(hostedInvocation.wrapperConfirmed, false,
    "dry-run diagnostics must report the environment marker, not infer confirmation from bind mode");

  const localDryRun = spawnSync(
    process.execPath,
    [startWebPath.pathname, "dev"],
    {
      cwd: workspaceRoot,
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "development",
        CI: "true",
        GITHUB_ACTIONS: "true",
        GITHUB_RUN_ID: "123456",
        GITHUB_WORKFLOW: "CI",
        GITHUB_JOB: "verify",
        RUNNER_NAME: "GitHub Actions 1",
        FEATURE_FLAGS_WEB_START_WRAPPER_CONFIRMED: "false",
        BETTER_AUTH_URL: "http://127.0.0.1:4317",
        ORGANIZATION_INVITATION_EMAIL_MODE: "stub",
        FEATURE_FLAGS_WEB_START_DRY_RUN: "true",
      },
    },
  );
  assert.equal(localDryRun.status, 0, localDryRun.stderr);
  const localInvocation = JSON.parse(localDryRun.stdout);
  assert.equal(localInvocation.host, "127.0.0.1");
  assert.equal(localInvocation.stubMode, true);
  assert.equal(localInvocation.loopbackBound, true);
  assert.equal(localInvocation.wrapperConfirmed, true);
  assert.deepEqual(localInvocation.args.slice(-4), [
    "--hostname",
    "127.0.0.1",
    "--port",
    "3000",
  ]);
});
