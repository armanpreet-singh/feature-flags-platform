import { Pool } from "pg";

const connectionString =
  process.env.AUTH_DATABASE_URL_DIRECT ?? process.env.AUTH_DATABASE_URL;
if (!connectionString) {
  throw new Error("AUTH_DATABASE_URL_DIRECT or AUTH_DATABASE_URL must be set.");
}
if (!process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.length < 32) {
  throw new Error("BETTER_AUTH_SECRET must be available to run resend quota cleanup.");
}

const pool = new Pool({
  connectionString,
  max: 1,
  connectionTimeoutMillis: 5_000,
  statement_timeout: 5_000,
});
let deletedRows = 0;
let batches = 0;

try {
  // Keep the current and previous two UTC-hour buckets. Process at most 10,000
  // rows per invocation so the scheduled task has a predictable write budget.
  for (; batches < 10; batches += 1) {
    const result = await pool.query(
      `WITH cutoff AS (
         SELECT date_bin(
           INTERVAL '1 hour',
           clock_timestamp(),
           TIMESTAMPTZ '2000-01-01 00:00:00+00'
         ) - INTERVAL '2 hours' AS hour_start
       ),
       expired AS (
         SELECT quota.ctid
         FROM auth.organization_invitation_resend_quota_window AS quota
         CROSS JOIN cutoff
         WHERE quota.hour_start < cutoff.hour_start
         ORDER BY quota.hour_start
         LIMIT 1000
       )
       DELETE FROM auth.organization_invitation_resend_quota_window AS quota
       USING expired
       WHERE quota.ctid = expired.ctid
       RETURNING 1`,
    );
    const removed = Number(result.rowCount ?? result.rows.length);
    deletedRows += removed;
    if (removed < 1_000) {
      batches += 1;
      break;
    }
  }

  process.stdout.write(JSON.stringify({
    checkedAt: new Date().toISOString(),
    retention: "current-and-previous-two-utc-hour-buckets",
    batches,
    deletedRows,
    remainingLimitReached: batches === 10,
  }, null, 2) + "\n");
} catch (error) {
  console.error("Unable to clean invitation resend quota history.", {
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
