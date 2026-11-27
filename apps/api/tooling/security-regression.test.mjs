import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = resolve(apiRoot, "../..");
const apiPackage = JSON.parse(readFileSync(resolve(apiRoot, "package.json"), "utf8"));
const rootPackage = JSON.parse(readFileSync(resolve(repoRoot, "package.json"), "utf8"));
const sdkPackage = JSON.parse(readFileSync(resolve(repoRoot, "packages/sdk/package.json"), "utf8"));
const workflow = readFileSync(resolve(repoRoot, ".github/workflows/ci.yml"), "utf8");

function assertWorkflowRuns(command, message) {
  const activeRunLine = workflow.split(/\r?\n/).some((line) => {
    return line.trim() === "run: " + command;
  });
  assert.ok(activeRunLine, message);
}

// Pin the security behavior suites to package scripts and active CI run
// steps. The tests in these modules verify behavior; this file detects drift
// that could silently stop those suites from running on every PR/main build.
const requiredApiSuites = [
  { script: "test:auth", files: ["auth-token-verifier.test.mjs", "auth-guard-http.test.mjs"] },
  { script: "test:organizations", files: ["organization-authorization.integration.mjs"] },
  { script: "test:management", files: ["management-api.integration.mjs"] },
  { script: "test:flags-api", files: ["feature-flags-api.integration.mjs"] },
  { script: "test:security-tenant", files: ["security-tenant-authorization.test.mjs"] },
  { script: "test:transaction-resilience", files: ["serializable-transaction.test.mjs"] },
  {
    script: "test:evaluation-api",
    files: [
      "evaluation-credential.service.test.mjs",
      "evaluation-rate-limit.test.mjs",
      "endpoint-rate-limit.test.mjs",
      "evaluation-event-stream.test.mjs",
      "evaluation-api.integration.mjs",
    ],
  },
  { script: "test:audit-schema", files: ["audit-schema.integration.mjs"] },
  { script: "test:audit-mutations", files: ["audit-mutations.integration.mjs"] },
  { script: "test:audit-api", files: ["audit-api.integration.mjs"] },
  { script: "test:approvals", files: ["approval-workflow.integration.mjs"] },
];

for (const suite of requiredApiSuites) {
  test(suite.script + " keeps its security regression modules in the package and CI", () => {
    const command = apiPackage.scripts?.[suite.script];
    assert.equal(typeof command, "string", "missing API package script: " + suite.script);
    assert.match(command, /node --test/, suite.script + " must execute Node's test runner");

    for (const file of suite.files) {
      const modulePath = resolve(apiRoot, "tooling", file);
      assert.ok(
        existsSync(modulePath),
        "security test module is missing: apps/api/tooling/" + file,
      );
      assert.match(
        readFileSync(modulePath, "utf8"),
        /\btest\s*\(/,
        "security test module has no test cases: apps/api/tooling/" + file,
      );
      assert.ok(command.includes(file), suite.script + " no longer runs " + file);
    }

    assertWorkflowRuns(
      "pnpm --filter @feature-flags/api " + suite.script,
      "CI no longer invokes " + suite.script + " as an active run step",
    );
  });
}

test("the aggregate SDK suite remains part of the PR/main CI security boundary", () => {
  const rootSdkTest = rootPackage.scripts?.["test:sdk"];
  const packageSdkTest = sdkPackage.scripts?.test;
  assert.equal(typeof rootSdkTest, "string", "missing root test:sdk script");
  assert.equal(typeof packageSdkTest, "string", "missing SDK package test script");
  assert.match(rootSdkTest, /pnpm --filter @feature-flags\/sdk test/);
  assert.match(packageSdkTest, /node --test .*tooling\/\*\.test\.mjs/);
  assertWorkflowRuns("pnpm test:sdk", "CI no longer invokes the SDK suite as an active run step");

  for (const file of [
    "client-initialization.test.mjs",
    "client-refresh.test.mjs",
    "client-resilience.test.mjs",
  ]) {
    const modulePath = resolve(repoRoot, "packages/sdk/tooling", file);
    assert.ok(
      existsSync(modulePath),
      "SDK security regression module is missing: packages/sdk/tooling/" + file,
    );
    assert.match(
      readFileSync(modulePath, "utf8"),
      /\btest\s*\(/,
      "SDK security regression module has no test cases: packages/sdk/tooling/" + file,
    );
  }
});

test("the security coverage contract itself is executed by CI", () => {
  assertWorkflowRuns(
    "pnpm --filter @feature-flags/api test:security-regression",
    "CI must execute this coverage contract as an active run step",
  );
});

test("the Fastify JSON body limit stays explicit and wired through the production adapter", () => {
  const options = readFileSync(resolve(apiRoot, "src/http/api-http-options.ts"), "utf8");
  const adapter = readFileSync(resolve(apiRoot, "src/http/api-fastify-adapter.ts"), "utf8");
  const main = readFileSync(resolve(apiRoot, "src/main.ts"), "utf8");

  assert.match(options, /API_HTTP_BODY_LIMIT_BYTES\s*=\s*256\s*\*\s*1024/);
  assert.match(
    adapter,
    /import\s*\{\s*API_HTTP_BODY_LIMIT_BYTES\s*\}\s*from\s*["']\.\/api-http-options\.js["']/,
  );
  assert.match(
    adapter,
    /new FastifyAdapter\(\{[\s\S]*?bodyLimit:\s*API_HTTP_BODY_LIMIT_BYTES/,
    "the production Fastify adapter must apply the explicit body ceiling",
  );
  assert.match(
    main,
    /createApiFastifyAdapter\(\s*environment\.logLevel,\s*metrics,\s*environment\.apiMetricsToken,?\s*\)/,
    "application startup must use the pinned adapter and pass optional metrics configuration",
  );
});
