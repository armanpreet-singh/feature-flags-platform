import "dotenv/config";
import { spawn } from "node:child_process";
import { Client } from "pg";

const INDEX_NAME = "analytics_event_rollup_occurred_idx";
const LOCK_CLASS_ID = 20261127;
const LOCK_OBJECT_ID = 133000;

function runPrismaMigrateDeploy() {
  return new Promise((resolve, reject) => {
    const command = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
    const child = spawn(
      command,
      ["exec", "prisma", "migrate", "deploy", "--config", "./prisma.config.ts"],
      {
        cwd: process.cwd(),
        env: process.env,
        stdio: "inherit",
        shell: process.platform === "win32",
      },
    );

    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(
        new Error(
          signal
            ? "Prisma migrate deploy was terminated by " + signal + "."
            : "Prisma migrate deploy exited with code " + String(code) + ".",
        ),
      );
    });
  });
}

function isExpectedIndex(index) {
  if (!index?.indisvalid || !index?.indisready) return false;

  const definition = String(index.index_definition ?? "")
    .replaceAll(String.fromCharCode(34), "")
    .replaceAll(/\s+/g, " ")
    .toLowerCase();

  return (
    definition.includes("using btree (occurred_at)") &&
    !definition.includes(" where ")
  );
}

async function ensureConcurrentRollupIndex() {
  const connectionString = process.env.DIRECT_URL;
  if (!connectionString) {
    throw new Error(
      "DIRECT_URL is required to build the analytics rollup index outside Prisma's migration transaction.",
    );
  }

  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 10_000,
    application_name: "feature-flags-api-rollup-index-migration",
  });

  await client.connect();

  try {
    // Serialize concurrent application builds that may run the same
    // preflight at the same time. This lock is separate from Prisma's lock.
    await client.query("SELECT pg_advisory_lock($1, $2)", [
      LOCK_CLASS_ID,
      LOCK_OBJECT_ID,
    ]);

    try {
      const result = await client.query(
        "SELECT index_info.indisvalid, index_info.indisready, " +
          "pg_get_indexdef(index_class.oid) AS index_definition " +
          "FROM pg_class AS index_class " +
          "JOIN pg_namespace AS index_namespace " +
          "ON index_namespace.oid = index_class.relnamespace " +
          "JOIN pg_index AS index_info ON index_info.indexrelid = index_class.oid " +
          "JOIN pg_class AS table_class ON table_class.oid = index_info.indrelid " +
          "JOIN pg_namespace AS table_namespace ON table_namespace.oid = table_class.relnamespace " +
          "WHERE index_namespace.nspname = $1 AND index_class.relname = $2 " +
          "AND table_namespace.nspname = $1 AND table_class.relname = 'analytics_event'",
        ["public", INDEX_NAME],
      );

      const existingIndex = result.rows[0];
      if (!isExpectedIndex(existingIndex)) {
        // A failed CREATE INDEX CONCURRENTLY can leave an invalid index.
        // Drop that remnant outside a transaction before retrying.
        if (existingIndex) {
          await client.query(
            'DROP INDEX CONCURRENTLY IF EXISTS "public"."analytics_event_rollup_occurred_idx"',
          );
        }

        await client.query(
          'CREATE INDEX CONCURRENTLY "analytics_event_rollup_occurred_idx" ON "public"."analytics_event" ("occurred_at")',
        );
      }

      await client.query(
        'COMMENT ON INDEX "public"."analytics_event_rollup_occurred_idx" IS ' +
          "'OBS-004: supports cross-environment UTC daily rollup date windows'",
      );
    } finally {
      await client.query("SELECT pg_advisory_unlock($1, $2)", [
        LOCK_CLASS_ID,
        LOCK_OBJECT_ID,
      ]);
    }
  } finally {
    await client.end();
  }
}

await runPrismaMigrateDeploy();
await ensureConcurrentRollupIndex();
