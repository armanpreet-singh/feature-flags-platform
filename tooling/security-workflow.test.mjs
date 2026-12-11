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

test('the committed workspace dependency audit is a blocking high-severity gate', async () => {
  const workflow = await readRepositoryFile('.github/workflows/security.yml');
  const auditStep = workflow.match(/- name: Audit the committed workspace lockfile([\s\S]*?)(?=\n  codeql:)/)?.[1];

  assert.ok(auditStep, 'the lockfile audit step must remain configured');
  assert.doesNotMatch(auditStep, /continue-on-error/);
  assert.match(auditStep, /pnpm audit --audit-level high/);
});

test('GAP-021 scoped overrides and the regenerated lockfile retain patched dependency versions', async () => {
  const workspace = await readRepositoryFile('pnpm-workspace.yaml');
  const lockfile = await readRepositoryFile('pnpm-lock.yaml');

  assert.match(workspace, /foreground-child>cross-spawn.*7\.1\.2/);
  assert.match(workspace, /@prisma\/config>effect.*3\.22\.1/);
  assert.match(workspace, /@nestjs\/cli>minimatch.*11\.0\.8/);

  assert.match(lockfile, /cross-spawn@7\.1\.2/);
  assert.match(lockfile, /foreground-child>cross-spawn: 7\.1\.2/);
  assert.match(lockfile, /cross-spawn: 7\.1\.2/);
  assert.ok(lockfile.includes('sha512-8BPK2r+sKWC8sDinRwLwrFMq2lXTBBwzYYEB9LiCznfMurOi4FOvQflq3XOLGG+HPdMSVpe+k/s96+AtDEOgPg=='));
  assert.match(lockfile, /effect@3\.22\.1/);
  assert.match(lockfile, /minimatch@11\.0\.8/);
  assert.doesNotMatch(lockfile, /cross-spawn@7\.0\.6|cross-spawn@7\.1\.0|cross-spawn: 7\.1\.0/);
  assert.doesNotMatch(lockfile, /effect@3\.20\.0/);
  assert.doesNotMatch(lockfile, /minimatch@11\.0\.5|minimatch@11\.0\.7/);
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

test('MergeGuard privileged operations only run from the trusted workflow_run workflow', async () => {
  const workflow = await readRepositoryFile('.github/workflows/mergeguard.yml');
  const triggerBlock = workflow.match(/^on:\s*\n([\s\S]*?)^permissions:/m)?.[1];

  assert.ok(triggerBlock, 'MergeGuard must declare its event trigger block');
  assert.match(triggerBlock, /^\s{2}workflow_run:/m);
  assert.doesNotMatch(triggerBlock, /^\s{2}pull_request:/m,
    'a pull_request trigger would execute PR-controlled workflow YAML with access to the merge bot token');
  assert.match(triggerBlock, /- CI\s*\n\s+- Security scanning/);
  assert.match(workflow, /group:\s*mergeguard-\$\{\{\s*github\.event\.workflow_run\.head_sha\s*\}\}/);
  assert.match(workflow, /if:\s*github\.event\.workflow_run\.event == 'pull_request'/);
  assert.doesNotMatch(workflow, /actions\/checkout/,
    'MergeGuard must not check out or execute files from the PR head');
  assert.match(workflow, /MERGEGUARD_BOT_TOKEN:\s*\$\{\{\s*secrets\.MERGEGUARD_BOT_TOKEN\s*\}\}/);
  assert.match(workflow, /bot\.rest\.users\.getAuthenticated/);
  assert.match(workflow, /botUser\.login !== 'FunctionFox-star'/);
  assert.match(workflow, /bot\.rest\.pulls\.merge\([\s\S]*?sha:\s*headSha/);
});

test('MergeGuard gates on the newest run per required workflow and waits for complete exact-head checks', async () => {
  const workflow = await readRepositoryFile('.github/workflows/mergeguard.yml');

  assert.match(workflow, /listWorkflowRunsForRepo/);
  assert.match(workflow, /const SHA_REGEX =/);
  assert.match(workflow, /WORKFLOW_TIMEOUT_MS = 30 \* 60 \* 1000/);
  assert.match(workflow, /CHECKS_TIMEOUT_MS = 10 \* 60 \* 1000/);
  assert.match(workflow, /MERGEABILITY_TIMEOUT_MS = 5 \* 60 \* 1000/);
  assert.match(workflow, /const isNewerRun = \(candidate, previous\) =>/);
  assert.match(workflow, /run\.head_sha !== headSha/);
  assert.match(workflow, /run\.event !== 'pull_request'/);
  assert.match(workflow, /const latestByWorkflow = new Map\(\)/);
  assert.match(workflow, /candidate\.created_at/);
  assert.match(workflow, /previous\.created_at/);
  assert.match(workflow, /candidate\.run_attempt/);
  assert.match(workflow, /previous\.run_attempt/);
  assert.match(workflow, /Number\.isNaN\(candidateTime\)/);
  assert.match(workflow, /Number\.isNaN\(previousTime\)/);
  assert.match(workflow, /workflowDeadline/);
  assert.match(workflow, /checksDeadline/);
  assert.match(workflow, /getRequiredRunSignature/);
  assert.match(workflow, /Waiting for GitHub to publish check-suite IDs/);
  assert.match(workflow, /Latest exact-head workflow changed before check validation/);
  assert.match(workflow, /const getLatestCheckPerJobPerSuite = checks =>/);
  assert.match(workflow, /const key = `\$\{check\.check_suite\?\.id\}:\$\{check\.name\}`;/);
  assert.doesNotMatch(workflow, /latestByCheck\.get\(check\.name\)/);
  assert.match(workflow, /stablePolls >= 2/);
  assert.match(workflow, /check_suite_id/);
  assert.match(workflow, /getCombinedStatusForRef/);
  assert.match(workflow, /current\.head\.sha !== headSha/);
  assert.match(workflow, /current\.draft \|\|/);
  assert.match(workflow, /current\.base\.ref !== defaultBranch/);
  assert.match(workflow, /current\.head\.repo\?\.full_name !== owner \+ '\/' \+ repo/);
  assert.match(workflow, /mergeability is still unknown after 5 minutes/);
  assert.match(workflow, /Latest required workflow attempt changed during check evaluation/);
  assert.doesNotMatch(workflow, /requiredRuns\.every\(run => run\.status === 'completed'\)/,
    'a cancelled historical run must not veto a newer successful run for the same workflow and SHA');
});

test('MergeGuard requires every gate job to succeed and only merges a clean PR', async () => {
  const workflow = await readRepositoryFile('.github/workflows/mergeguard.yml');

  assert.match(workflow, /check\.conclusion !== 'success'/);
  assert.match(workflow, /current\.mergeable_state !== 'clean'/);
  assert.match(workflow, /newer failed\/cancelled attempt deliberately vetoes an older success/);
});
