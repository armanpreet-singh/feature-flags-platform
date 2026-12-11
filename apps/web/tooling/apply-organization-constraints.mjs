import { readFile } from "node:fs/promises";
import { Pool } from "pg";

const connectionString =
  process.env.AUTH_DATABASE_URL_DIRECT ?? process.env.AUTH_DATABASE_URL;
if (!connectionString) {
  throw new Error("AUTH_DATABASE_URL_DIRECT or AUTH_DATABASE_URL must be set");
}

const membershipMigration = await readFile(
  new URL("../migrations/0001_organization_membership_constraints.sql", import.meta.url),
  "utf8",
);
const invitationIndexMigration = await readFile(
  new URL("../migrations/0002_pending_invitation_admin_index.sql", import.meta.url),
  "utf8",
);

const pool = new Pool({
  connectionString,
  max: 1,
  connectionTimeoutMillis: 5_000,
});

let membershipTransactionOpen = false;

try {
  await pool.query("BEGIN");
  membershipTransactionOpen = true;
  await pool.query(membershipMigration);
  await pool.query("COMMIT");
  membershipTransactionOpen = false;

  const existingIndex = await pool.query(
    `SELECT pg_get_indexdef(indexrelid) AS indexdef, indisvalid
     FROM pg_index
     WHERE indexrelid = to_regclass($1)`,
    ["auth.invitation_org_status_created_id_idx"],
  );
  if (existingIndex.rowCount === 0) {
    // CREATE INDEX CONCURRENTLY must run outside a transaction block.
    await pool.query(invitationIndexMigration);
  }

  const verifiedIndex = await pool.query(
    `SELECT pg_get_indexdef(indexrelid) AS indexdef, indisvalid
     FROM pg_index
     WHERE indexrelid = to_regclass($1)`,
    ["auth.invitation_org_status_created_id_idx"],
  );
  const indexDefinition = verifiedIndex.rows[0]?.indexdef ?? "";
  const correctDefinition =
    indexDefinition.includes('("organizationId", status, "createdAt" DESC, id DESC)');
  if (
    verifiedIndex.rowCount !== 1 ||
    verifiedIndex.rows[0].indisvalid !== true ||
    !correctDefinition
  ) {
    throw new Error(
      "The pending-invitation index is missing, invalid or has an unexpected definition; inspect it before retrying.",
    );
  }

  console.log("Organization membership constraints and pending-invitation index are applied.");
} catch (error) {
  if (membershipTransactionOpen) {
    await pool.query("ROLLBACK").catch(() => undefined);
  }
  throw error;
} finally {
  await pool.end();
}
