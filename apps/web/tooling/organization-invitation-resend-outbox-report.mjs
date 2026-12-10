import { Pool } from "pg";

import { createOrganizationInvitationResendStore } from "../lib/organization-invitation-resend-store.mjs";

const connectionString =
  process.env.AUTH_DATABASE_URL_DIRECT ?? process.env.AUTH_DATABASE_URL;
if (!connectionString) {
  throw new Error("AUTH_DATABASE_URL_DIRECT or AUTH_DATABASE_URL must be set.");
}

const pool = new Pool({
  connectionString,
  max: 1,
  connectionTimeoutMillis: 5_000,
  statement_timeout: 5_000,
});

try {
  const report = await createOrganizationInvitationResendStore(pool).getGenerationStats();
  const alerts = [];

  for (const item of report.outbox) {
    if (item.status === "provider_accepted" && item.providerAcceptedOverFiveMinutes > 0) {
      alerts.push({
        severity: "critical",
        code: "provider_accepted_unreconciled",
        count: item.providerAcceptedOverFiveMinutes,
        oldestAgeSeconds: item.oldestAgeSeconds,
      });
    }
    if (item.status === "sending" && item.expiredLeaseCount > 0) {
      alerts.push({
        severity: "warning",
        code: "resend_lease_expired",
        count: item.expiredLeaseCount,
        oldestAgeSeconds: item.oldestAgeSeconds,
      });
    }
    if (item.status === "retryable" && item.retryableReadyCount > 0) {
      alerts.push({
        severity: "warning",
        code: "resend_retryable_waiting_for_request",
        count: item.retryableReadyCount,
        oldestAgeSeconds: item.oldestAgeSeconds,
      });
    }
    if (item.status === "failed" && item.count > 0) {
      alerts.push({
        severity: "warning",
        code: "resend_generation_failed",
        count: item.count,
        oldestAgeSeconds: item.oldestAgeSeconds,
      });
    }
  }

  for (const quota of report.quotas) {
    if (quota.deniedAttempts > 0) {
      alerts.push({
        severity: "warning",
        code: "resend_quota_denied",
        kind: quota.kind,
        deniedAttempts: quota.deniedAttempts,
        activeSubjects: quota.activeSubjects,
      });
    }
  }

  const output = {
    checkedAt: new Date().toISOString(),
    databaseScope: "shared auth PostgreSQL database",
    outbox: report.outbox,
    quotas: report.quotas,
    alerts,
  };
  process.stdout.write(JSON.stringify(output, null, 2) + "\n");
  if (alerts.some((alert) => alert.severity === "critical")) {
    process.exitCode = 2;
  }
} catch (error) {
  console.error("Unable to read invitation resend outbox health.", {
    errorName: error instanceof Error ? error.name : "unknown",
    errorCode:
      typeof error === "object" && error !== null && "code" in error
        ? String(error.code ?? "unknown")
        : "unknown",
  });
  process.exitCode = 1;
} finally {
  await pool.end();
}
