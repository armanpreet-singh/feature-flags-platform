import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const repositoryRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const readRepositoryFile = (path) => readFile(resolve(repositoryRoot, path), "utf8");

test("the workspace exposes a version-pinned Biome lint command", async () => {
  const manifest = JSON.parse(await readRepositoryFile("package.json"));
  assert.equal(
    manifest.scripts?.lint,
    "pnpm dlx @biomejs/biome@2.6.10 lint . --max-diagnostics=1000",
  );
});

test("Biome lints JavaScript and TypeScript sources without formatting files", async () => {
  const config = JSON.parse(await readRepositoryFile("biome.json"));

  assert.equal(config.vcs?.enabled, true);
  assert.equal(config.vcs?.clientKind, "git");
  assert.equal(config.vcs?.useIgnoreFile, true);
  assert.equal(config.formatter?.enabled, false);
  assert.equal(config.javascript?.parser?.unsafeParameterDecoratorsEnabled, true);
  assert.equal(config.linter?.enabled, true);
  assert.equal(config.linter?.rules?.preset, "recommended");
  assert.equal(config.linter?.rules?.suspicious?.noControlCharactersInRegex, "off");
  assert.deepEqual(
    config.files?.includes,
    [
      "**/*.js",
      "**/*.jsx",
      "**/*.mjs",
      "**/*.cjs",
      "**/*.ts",
      "**/*.tsx",
      "**/*.mts",
      "**/*.cts",
    ],
  );
});

test("the primary CI workflow runs lint as a blocking check", async () => {
  const workflow = await readRepositoryFile(".github/workflows/ci.yml");
  const lintStepStart = workflow.indexOf("- name: Lint workspace JavaScript and TypeScript sources");
  assert.notEqual(lintStepStart, -1, "the lint step must remain present in the primary CI workflow");
  const nextStepStart = workflow.indexOf("\n      - name:", lintStepStart + 1);
  const lintStep = workflow.slice(lintStepStart, nextStepStart === -1 ? undefined : nextStepStart);
  assert.match(lintStep, /run: pnpm lint/);
  assert.doesNotMatch(lintStep, /continue-on-error/);
});
