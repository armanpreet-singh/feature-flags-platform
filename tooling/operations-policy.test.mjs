import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const policy = JSON.parse(
  await readFile(new URL("../ops/production-operations-policy.json", import.meta.url), "utf8"),
);
const workflow = await readFile(
  new URL("../.github/workflows/production-monitor.yml", import.meta.url),
  "utf8",
);
const runbook = await readFile(
  new URL("../docs/OPERATIONS_RUNBOOK.md", import.meta.url),
  "utf8",
);

test("production synthetic monitoring has an explicit bounded cadence and probe contract", () => {
  assert.equal(policy.syntheticMonitoring.intervalMinutes, 15);
  assert.equal(policy.syntheticMonitoring.timeoutMs, 10_000);
  assert.equal(policy.syntheticMonitoring.attempts, 2);
  assert.deepEqual(
    policy.syntheticMonitoring.checks.map((check) => check.path),
    ["/", "/health", "/health/ready"],
  );
  assert.match(workflow, /cron: ["']\*\/15 \* \* \* \*["']/);
  assert.match(workflow, /PRODUCTION_WEB_URL/);
  assert.match(workflow, /PRODUCTION_API_URL/);
});

test("production error tracking contract is explicit about log correlation and external-export gap", () => {
  assert.equal(policy.errorTracking.provider, "render-log-explorer");
  assert.equal(policy.errorTracking.correlationHeader, "x-request-id");
  assert.equal(policy.errorTracking.renderGatewayHeader, "Rndr-Id");
  assert.equal(policy.errorTracking.externalLogExportRequiredForProduction, true);
  assert.equal(policy.errorTracking.externalExceptionGroupingConfigured, false);
  assert.match(runbook, /exception-grouping destination.*not configured/i);
  assert.match(runbook, /x-request-id/i);
  assert.match(runbook, /Rndr-Id/i);
});

test("Neon backup policy requires paid-plan PITR, daily snapshots and a non-finalized restore drill", () => {
  assert.equal(policy.neonBackup.minimumPlanForSevenDayHistory, "Launch");
  assert.equal(policy.neonBackup.historyRetentionSeconds, 7 * 24 * 60 * 60);
  assert.equal(policy.neonBackup.snapshotSchedule[0].frequency, "daily");
  assert.equal(policy.neonBackup.snapshotSchedule[0].retentionSeconds, 30 * 24 * 60 * 60);
  assert.equal(policy.neonBackup.preMigrationSnapshotRequired, true);
  assert.equal(policy.neonBackup.restoreDrillIntervalMonths, 3);
  assert.equal(policy.neonBackup.restoreTarget, "new-unfinalized-branch");
  assert.match(runbook, /Never auto-finalize or overwrite the production branch/i);
});

test("operations runbook does not imply that monitoring or backups are already provisioned", () => {
  assert.match(runbook, /not been provisioned/i);
  assert.match(runbook, /production Render services and Neon project have not been provisioned/i);
  assert.match(runbook, /no production backup schedule is active/i);
});
