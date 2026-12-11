import { readFile } from "node:fs/promises";
import { Pool } from "pg";

import {
  PENDING_INVITATION_ADMIN_INDEX_COLUMNS,
  PENDING_INVITATION_ADMIN_INDEX_REGCLASS,
} from "../lib/pending-invitation-admin-index.mjs";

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
const invitationIndexName = PENDING_INVITATION_ADMIN_INDEX_REGCLASS;
const expectedInvitationIndexColumns = PENDING_INVITATION_ADMIN_INDEX_COLUMNS;

const pool = new Pool({
  connectionString,
  max: 1,
  connectionTimeoutMillis: 5_000,
});
let client;
let transactionOpen = false;
let releaseError;

function assertValidInvitationIndex(indexResult) {
  if (indexResult.rowCount !== 1) {
    throw new Error(
      "The pending-invitation index is missing. Rerun the organization-constraints command.",
    );
  }

  const index = indexResult.rows[0];
  if (index.indisvalid !== true) {
    throw new Error(
      "The pending-invitation index is invalid, likely from a failed concurrent build. " +
        "Run `DROP INDEX CONCURRENTLY auth.invitation_org_status_created_id_idx` " +
        "and rerun the organization-constraints command.",
    );
  }

  const columnsMatch = index.indexdef.match(
    /\bON\s+auth\.invitation\s+USING\s+btree\s+(\([^)]*\))/i,
  );
  if (columnsMatch?.[1] !== expectedInvitationIndexColumns) {
    throw new Error(
      "The pending-invitation index has an unexpected definition. " +
        "Run `DROP INDEX CONCURRENTLY auth.invitation_org_status_created_id_idx` " +
        "and rerun the organization-constraints command.",
    );
  }
}

try {
  client = await pool.connect();
  await client.query("BEGIN");
  transactionOpen = true;
  for (const migration of migrations) {
    await client.query(migration);
  }
  await client.query("COMMIT");
  transactionOpen = false;

  // CREATE INDEX CONCURRENTLY must run after the constraint transaction commits;
  // PostgreSQL does not allow concurrent index builds inside a transaction block.
  const existingInvitationIndex = await client.query(
    `SELECT pg_get_indexdef(indexrelid) AS indexdef, indisvalid
     FROM pg_index
     WHERE indexrelid = to_regclass($1)`,
    [invitationIndexName],
  );
  if (existingInvitationIndex.rowCount === 0) {
    // PostgreSQL marks a successful concurrent build valid before this command
    // returns. A false indisvalid afterward therefore signals a failed build.
    await client.query(invitationIndexMigration);
  } else {
    assertValidInvitationIndex(existingInvitationIndex);
  }

  const verifiedInvitationIndex = await client.query(
    `SELECT pg_get_indexdef(indexrelid) AS indexdef, indisvalid
     FROM pg_index
     WHERE indexrelid = to_regclass($1)`,
    [invitationIndexName],
  );
  assertValidInvitationIndex(verifiedInvitationIndex);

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
  if (client) {
    client.release(releaseError);
  }
  await pool.end();
}
