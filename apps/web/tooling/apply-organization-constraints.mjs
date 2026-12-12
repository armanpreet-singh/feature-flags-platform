import { readFile } from "node:fs/promises";
import { Pool } from "pg";

import {
  assertValidPendingInvitationAdminIndex,
  PENDING_INVITATION_ADMIN_INDEX_CATALOG_QUERY,
  PENDING_INVITATION_ADMIN_INDEX_COLUMNS,
  PENDING_INVITATION_ADMIN_INDEX_NAME,
  PENDING_INVITATION_ADMIN_INDEX_REGCLASS,
} from "./pending-invitation-admin-index.mjs";

const connectionString =
  process.env.AUTH_DATABASE_URL_DIRECT ?? process.env.AUTH_DATABASE_URL;
if (!connectionString) {
  throw new Error("AUTH_DATABASE_URL_DIRECT or AUTH_DATABASE_URL must be set");
}

const migrations = await Promise.all([
  "0001_organization_membership_constraints.sql",
  "0002_organization_invitation_resend_outbox.sql",
].map((name) => readFile(new URL("../migrations/" + name, import.meta.url), "utf8")));
const invitationIndexMigration = await readFile(
  new URL("../migrations/0003_pending_invitation_admin_index.sql", import.meta.url),
  "utf8",
);
const expectedIndexStatement =
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS ${PENDING_INVITATION_ADMIN_INDEX_NAME}\n  ON auth.invitation ${PENDING_INVITATION_ADMIN_INDEX_COLUMNS};`;
const normalizeSql = (sql) =>
  sql.replace(/--[^\r\n]*/g, "").replace(/\s+/g, " ").trim();
if (normalizeSql(invitationIndexMigration) !== normalizeSql(expectedIndexStatement)) {
  throw new Error(
    "The pending-invitation index migration does not match its exact shared tooling definition.",
  );
}

// A namespaced text hash creates a stable 64-bit advisory-lock key without
// reserving a magic integer that could collide with another subsystem's lock.
const advisoryLockName =
  "feature-flags-platform:organization-constraints-apply";
const pool = new Pool({
  connectionString,
  max: 1,
  connectionTimeoutMillis: 5_000,
});
let client;
let transactionOpen = false;
let advisoryLockAcquired = false;
let statementTimeoutSet = false;
let lockTimeoutSet = false;
let releaseError;

try {
  client = await pool.connect();

  // Serialize the entire apply sequence, including the transactional migrations.
  // Acquiring the lock only before the concurrent index DDL still allows a
  // second invocation's migration transaction to overlap CREATE INDEX
  // CONCURRENTLY; PostgreSQL can deadlock those operations on auth.invitation.
  // The session lock therefore starts before BEGIN and remains held through
  // catalog inspection, repair, build and final verification.
  await client.query("SET statement_timeout = '10min'");
  statementTimeoutSet = true;
  await client.query(
    "SELECT pg_advisory_lock(hashtextextended($1, 0))",
    [advisoryLockName],
  );
  advisoryLockAcquired = true;

  await client.query("BEGIN");
  transactionOpen = true;
  for (const migration of migrations) {
    await client.query(migration);
  }
  await client.query("COMMIT");
  transactionOpen = false;

  // CREATE/DROP INDEX CONCURRENTLY must run after the constraint transaction
  // commits; PostgreSQL prohibits concurrent index DDL inside transaction blocks.
  // A bounded lock wait prevents a long-running invitation-table transaction
  // from holding deployment indefinitely.
  await client.query("SET lock_timeout = '15s'");
  lockTimeoutSet = true;

  let existingInvitationIndex = await client.query(
    PENDING_INVITATION_ADMIN_INDEX_CATALOG_QUERY,
    [PENDING_INVITATION_ADMIN_INDEX_REGCLASS],
  );

  if (existingInvitationIndex.rowCount === 1 &&
      existingInvitationIndex.rows[0].indisvalid !== true) {
    // A failed concurrent build leaves an invalid catalog entry. With our
    // advisory lock held, no other invocation of this script can still be
    // building it, so remove the invalid artifact and rebuild in this run.
    console.warn(
      `Repairing invalid pending-invitation index ${PENDING_INVITATION_ADMIN_INDEX_REGCLASS}.`,
    );
    await client.query(
      `DROP INDEX CONCURRENTLY IF EXISTS ${PENDING_INVITATION_ADMIN_INDEX_REGCLASS}`,
    );
    existingInvitationIndex = await client.query(
      PENDING_INVITATION_ADMIN_INDEX_CATALOG_QUERY,
      [PENDING_INVITATION_ADMIN_INDEX_REGCLASS],
    );
  }

  if (existingInvitationIndex.rowCount === 1) {
    // A valid but unexpected index is not dropped automatically: it may be an
    // operator-managed object, so fail with precise catalog validation instead.
    assertValidPendingInvitationAdminIndex(existingInvitationIndex);
  } else {
    await client.query(invitationIndexMigration);
  }

  const verifiedInvitationIndex = await client.query(
    PENDING_INVITATION_ADMIN_INDEX_CATALOG_QUERY,
    [PENDING_INVITATION_ADMIN_INDEX_REGCLASS],
  );
  assertValidPendingInvitationAdminIndex(verifiedInvitationIndex);

  console.log(
    "Organization membership constraints, invitation resend outbox and pending-invitation index are applied.",
  );
} catch (error) {
  if (client && transactionOpen) {
    try {
      await client.query("ROLLBACK");
      transactionOpen = false;
    } catch (rollbackError) {
      releaseError = rollbackError instanceof Error
        ? rollbackError
        : new Error("Organization constraint migration rollback failed.");
    }
  }
  throw error;
} finally {
  // The connection belongs exclusively to this one-shot script and the
  // pool is closed below, but reset changed session settings on every exit
  // path before releasing the session-level advisory lock.
  if (client && (lockTimeoutSet || statementTimeoutSet)) {
    try {
      if (lockTimeoutSet) await client.query("RESET lock_timeout");
      if (statementTimeoutSet) await client.query("RESET statement_timeout");
    } catch (resetError) {
      releaseError = resetError instanceof Error
        ? resetError
        : new Error("Could not reset organization index DDL timeouts.");
    }
  }
  if (client && advisoryLockAcquired) {
    try {
      await client.query(
        "SELECT pg_advisory_unlock(hashtextextended($1, 0)) AS unlocked",
        [advisoryLockName],
      );
    } catch (unlockError) {
      releaseError = unlockError instanceof Error
        ? unlockError
        : new Error("Could not release organization index apply lock.");
    }
  }
  if (client) {
    client.release(releaseError);
  }
  await pool.end();
}
