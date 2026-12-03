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
  const actionRefs = [...workflow.matchAll(/^\s+uses:\s+[^@\s]+@([^\s#]+)/gm)]
    .map((match) => match[1]);

  assert.equal(actionRefs.length, 5);
  assert.ok(actionRefs.every((ref) => /^[a-f0-9]{40}$/.test(ref)));
});

test('baseline dependency advisories remain visible without blocking this scanning increment', async () => {
  const workflow = await readRepositoryFile('.github/workflows/security.yml');
  const auditStep = workflow.match(/- name: Audit the committed workspace lockfile([\\s\\S]*?)(?=\\n  codeql:)/)?.[1];

  assert.ok(auditStep, 'the lockfile audit step must remain configured');
  assert.match(auditStep, /continue-on-error:\\s*true/);
  assert.match(auditStep, /pnpm audit --audit-level high/);
});

test('workspace dependency audit runs at a high-severity threshold using the pinned toolchain', async () => {
  const workflow = await readRepositoryFile('.github/workflows/security.yml');

  assert.match(workflow, /pnpm-audit:\s*\n\s+name: Audit workspace dependencies/);
  assert.match(workflow, /node-version: 26\.13\.1/);
  assert.match(workflow, /pnpm@12\.21\.0/);
  assert.match(workflow, /pnpm audit --audit-level high/);
});

test('unsupported Dependency Review is not enabled until the repository Dependency Graph is active', async () => {
  const workflow = await readRepositoryFile('.github/workflows/security.yml');

  assert.doesNotMatch(workflow, /dependency-review-action/);
  assert.doesNotMatch(workflow, /^\s*dependency-review:/m);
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
