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

// These suites contain the behavior-level regressions for the reviewed security
// boundaries. This test pins both their package scripts and their CI invocation,
// so a future workflow/package cleanup cannot silently stop executing them.
const requiredApiSuites = [
  {
    script: "test:auth",
    files: ["auth-token-verifier.test.mjs", "auth-guard-http.test.mjs"],
  },
  {
    script: "test:organizations",
    files: ["organization-authorization.integration.mjs"],
  },
  {
    script: "test:management",
    files: ["management-api.integration.mjs"],
  },
  {
    script: "test:flags-api",
    files: ["feature-flags-api.integration.mjs"],
  },
  {
    script: "test:security-tenant",
    files: ["security-tenant-authorization.test.mjs"],
  },
  {
    script: "test:transaction-resilience",
    files: ["serializable-transaction.test.mjs"],
  },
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
  {
    script: "test:audit-schema",
    files: ["audit-schema.integration.mjs"],
  },
  {
    script: "test:audit-mutations",
    files: ["audit-mutations.integration.mjs"],
  },
  {
    script: "test:audit-api",
    files: ["audit-api.integration.mjs"],
  },
  {
    script: "test:approvals",
    files: ["approval-workflow.integration.mjs"],
  },
];

for (const suite of requiredApiSuites) {
  test(`${suite.script} keeps its security regression modules in the package and CI`, () => {
    const command = apiPackage.scripts[suite.script];
    assert.equal(typeof command, "string", `missing API package script: ${suite.script}`);
    assert.match(command, /node --test/, `${suite.script} must execute Node's test runner`);

    for (const file of suite.files) {
      assert.ok(command.includes(file), `${suite.script} no longer runs ${file}`);
      assert.ok(
        existsSync(resolve(apiRoot, "tooling", file)),
        `security test module is missing: apps/api/tooling/${file}`,
      );
    }

    assert.ok(
      workflow.includes(`pnpm --filter @feature-flags/api ${suite.script}`),
      `CI no longer invokes ${suite.script}`,
    );
  });
}

test("the aggregate SDK suite remains part of the PR/main CI security boundary", () => {
  assert.match(
    rootPackage.scripts["test:sdk"],
    /pnpm --filter @feature-flags\/sdk test/,
  );
  assert.match(sdkPackage.scripts.test, /node --test .*tooling\/\*\.test\.mjs/);
  assert.ok(workflow.includes("pnpm test:sdk"), "CI no longer invokes the SDK test suite");

  for (const file of [
    "client-initialization.test.mjs",
    "client-refresh.test.mjs",
    "client-resilience.test.mjs",
  ]) {
    assert.ok(
      existsSync(resolve(repoRoot, "packages/sdk/tooling", file)),
      `SDK security regression module is missing: packages/sdk/tooling/${file}`,
    );
  }
});

test("the security coverage contract itself is executed by CI", () => {
  assert.ok(
    workflow.includes("pnpm --filter @feature-flags/api test:security-regression"),
    "CI must execute this coverage contract on pushes and pull requests",
  );
});

test("the Fastify JSON body limit stays explicit and wired at application startup", () => {
  const options = readFileSync(resolve(apiRoot, "src/http/api-http-options.ts"), "utf8");
  const main = readFileSync(resolve(apiRoot, "src/main.ts"), "utf8");

  assert.match(options, /API_HTTP_BODY_LIMIT_BYTES\s*=\s*256\s*\*\s*1024/);
  assert.match(main, /import\s*\{\s*API_HTTP_BODY_LIMIT_BYTES\s*\}\s*from\s*["']\.\/http\/api-http-options\.js["']/);
  assert.match(
    main,
    /new FastifyAdapter\(\{\s*bodyLimit:\s*API_HTTP_BODY_LIMIT_BYTES\s*\}\)/,
    "the tested body ceiling must be applied to the production Fastify adapter",
  );
});
