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
let client;
let releaseError;

try {
  client = await pool.connect();
  await client.query("BEGIN");
  for (const migration of migrations) {
    await client.query(migration);
  }
  await client.query("COMMIT");
  console.log("Organization membership and invitation resend constraints are applied.");
} catch (error) {
  if (client) {
    try {
      await client.query("ROLLBACK");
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
