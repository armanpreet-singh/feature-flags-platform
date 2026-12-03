import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repositoryRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const readRepositoryFile = (path) => readFile(resolve(repositoryRoot, path), 'utf8');

test('CodeQL scans JavaScript and TypeScript on PRs, main pushes and a weekly schedule', async () => {
  const workflow = await readRepositoryFile('.github/workflows/security.yml');

  assert.match(workflow, /pull_request:\s*\n\s+branches:\s*\n\s+- main/);
  assert.match(workflow, /push:\s*\n\s+branches:\s*\n\s+- main/);
  assert.match(workflow, /schedule:\s*\n\s+- cron:/);
  assert.match(workflow, /languages:\s*javascript-typescript/);
  assert.match(workflow, /build-mode:\s*none/);
  assert.match(workflow, /queries:\s*security-extended/);
  assert.match(workflow, /security-events:\s*write/);

  const codeqlPins = [...workflow.matchAll(/uses:\s*github\/codeql-action\/(?:init|analyze)@([a-f0-9]{40})/g)]
    .map((match) => match[1]);
  assert.equal(codeqlPins.length, 2);
  assert.equal(new Set(codeqlPins).size, 1, 'init and analyze must use the same pinned release');
});

test('all external actions in the security workflow are pinned to full commit SHAs', async () => {
  const workflow = await readRepositoryFile('.github/workflows/security.yml');
  const actionRefs = [...workflow.matchAll(/^\\s+uses:\\s+[^@\\s]+@([^\\s#]+)/gm)]
    .map((match) => match[1]);

  assert.equal(actionRefs.length, 6);
  assert.ok(actionRefs.every((ref) => /^[a-f0-9]{40}$/.test(ref)));
});

test('workspace dependency audit runs at a high-severity threshold using the pinned toolchain', async () => {
  const workflow = await readRepositoryFile('.github/workflows/security.yml');

  assert.match(workflow, /pnpm-audit:\s*\n\s+name: Audit workspace dependencies/);
  assert.match(workflow, /node-version: 26\.13\.1/);
  assert.match(workflow, /pnpm@12\.21\.0/);
  assert.match(workflow, /pnpm audit --audit-level high/);
});

test('dependency review blocks newly introduced high-severity vulnerabilities without write permissions', async () => {
  const workflow = await readRepositoryFile('.github/workflows/security.yml');

  assert.match(workflow, /dependency-review:\s*\n\s+name:/);
  assert.match(workflow, /if: github\.event_name == 'pull_request'/);
  assert.match(workflow, /fail-on-severity:\s*high/);
  assert.match(workflow, /comment-summary-in-pr:\s*never/);
  assert.doesNotMatch(workflow, /pull-requests:\s*write/);
  assert.match(workflow, /uses:\s*actions\/dependency-review-action@[a-f0-9]{40}/);
});

test('Dependabot keeps commit-pinned GitHub Actions updates under review', async () => {
  const config = await readRepositoryFile('.github/dependabot.yml');

  assert.match(config, /package-ecosystem:\s*github-actions/);
  assert.match(config, /directory:\s*\//);
  assert.match(config, /interval:\s*weekly/);
});

test('the primary pull-request and main CI workflow runs the security configuration contract test', async () => {
  const workflow = await readRepositoryFile('.github/workflows/ci.yml');

  assert.match(workflow, /node --test \.\/tooling\/security-workflow\.test\.mjs/);
});
