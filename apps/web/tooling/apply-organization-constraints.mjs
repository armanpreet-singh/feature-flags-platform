import { readFile } from "node:fs/promises";
import { Pool } from "pg";

const connectionString =
  process.env.AUTH_DATABASE_URL_DIRECT ?? process.env.AUTH_DATABASE_URL;
if (!connectionString) {
  throw new Error("AUTH_DATABASE_URL_DIRECT or AUTH_DATABASE_URL must be set");
}

const migrations = await Promise.all([
  "0001_organization_membership_constraints.sql",
  "0002_organization_invitation_resend_outbox.sql",
].map((name) => readFile(new URL("../migrations/" + name, import.meta.url), "utf8")));

const pool = new Pool({
  connectionString,
  max: 1,
  connectionTimeoutMillis: 5_000,
});

try {
  await pool.query("BEGIN");
  for (const migration of migrations) {
    await pool.query(migration);
  }
  await pool.query("COMMIT");
  console.log("Organization membership and invitation resend constraints are applied.");
} catch (error) {
  await pool.query("ROLLBACK").catch(() => undefined);
  throw error;
} finally {
  await pool.end();
}
