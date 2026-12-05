/**
 * Optional one-way export from the original Turso database.
 *
 * The script is strictly read-only: it issues SELECTs only, prints no
 * credentials and never mutates the remote database. The resulting JSON can be
 * imported into the native application with Settings → Data & backups → Import
 * file, or inspected before importing.
 *
 * Usage:
 *   npx tsx scripts/legacy-turso-export.ts [output.json]
 *
 * Requires TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in `.env.local`.
 */
import { writeFileSync } from "node:fs";

import { createClient } from "@libsql/client";
import { config } from "dotenv";

config({ path: ".env.local" });
config();

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
if (!url || !authToken) {
  console.error(
    "TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are required in .env.local. Nothing was read.",
  );
  process.exit(1);
}

const output =
  process.argv[2] ?? `legacy-turso-export-${new Date().toISOString().slice(0, 10)}.json`;

const client = createClient({ url, authToken });

async function main() {
  const tables = (
    await client.execute(
      "select name from sqlite_master where type = 'table' and name like 'cricket\\_%' escape '\\' order by name",
    )
  ).rows.map((row) => String(row.name));

  console.log(`Exporting ${tables.length} tables (read-only) to ${output}.`);
  const payload: Record<string, unknown[]> = {};

  for (const table of tables) {
    const result = await client.execute(`select * from "${table.replace(/"/g, '""')}"`);
    payload[table] = result.rows as unknown[];
    console.log(`  - ${table}: ${result.rows.length} rows`);
  }

  writeFileSync(
    output,
    JSON.stringify(
      {
        kind: "legacy-turso",
        version: 1,
        exportedAt: new Date().toISOString(),
        source: new URL(url!).host,
        tables: payload,
      },
      null,
      2,
    ),
    "utf8",
  );
  console.log("Done. The remote database was not modified.");
  client.close();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  client.close();
  process.exit(1);
});
