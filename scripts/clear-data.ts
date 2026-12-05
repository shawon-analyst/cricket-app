/**
 * Delete every row from every application table, keeping the schema and the
 * Drizzle migration history intact so `npm run db:migrate` stays a no-op.
 *
 * Usage:
 *   npx tsx scripts/clear-data.ts          # dry run, prints the plan
 *   npx tsx scripts/clear-data.ts --yes    # actually delete
 */
import { config } from "dotenv";
import type { Client } from "@libsql/client";

config({ path: ".env.local" });
config();

const CONFIRMED = process.argv.includes("--yes");
/** Migration bookkeeping is not application data; deleting it would make the
 * next `db:migrate` try to re-create tables that still exist. */
const PROTECTED = new Set(["__drizzle_migrations"]);

type TableInfo = {
  name: string;
  rows: number;
  references: string[];
};

type Database = {
  client: Client;
  databaseTarget: () => string;
};

let database: Database | undefined;

function requireDatabase(): Database {
  if (!database) throw new Error("Database module has not been loaded yet.");
  return database;
}

async function listTables(): Promise<string[]> {
  const { client } = requireDatabase();
  const result = await client.execute(
    "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name",
  );
  return result.rows
    .map((row) => String(row.name))
    .filter((name) => !PROTECTED.has(name));
}

async function describe(table: string): Promise<TableInfo> {
  const { client } = requireDatabase();
  const count = await client.execute(`select count(*) as n from "${table}"`);
  const fks = await client.execute(`pragma foreign_key_list("${table}")`);
  return {
    name: table,
    rows: Number(count.rows[0]?.n ?? 0),
    references: fks.rows.map((row) => String(row.table)),
  };
}

/**
 * Children must be emptied before their parents. A table that no other table
 * points at can go first; anything involved in a cycle falls back to the end
 * of the list, where foreign key enforcement is disabled for the batch.
 */
function deletionOrder(tables: TableInfo[]): string[] {
  const remaining = new Map(tables.map((table) => [table.name, table]));
  const order: string[] = [];

  while (remaining.size > 0) {
    const next = [...remaining.values()].find((table) =>
      [...remaining.keys()].every(
        (other) =>
          other === table.name ||
          !remaining.get(other)!.references.includes(table.name),
      ),
    );
    if (!next) break;
    order.push(next.name);
    remaining.delete(next.name);
  }

  // Any leftover table is part of a foreign key cycle.
  return [...order, ...remaining.keys()];
}

async function main() {
  const dbModule = await import("../src/lib/db/index");
  database = {
    client: dbModule.client,
    databaseTarget: dbModule.databaseTarget,
  };
  const { client, databaseTarget } = database;

  const tables = await Promise.all((await listTables()).map(describe));
  const order = deletionOrder(tables);
  const byName = new Map(tables.map((table) => [table.name, table]));
  const totalRows = tables.reduce((sum, table) => sum + table.rows, 0);

  console.log(`Database: ${databaseTarget()}`);
  console.log(`Tables: ${tables.length}, rows: ${totalRows}`);
  for (const name of order) {
    console.log(`  ${name.padEnd(28)} ${byName.get(name)!.rows} rows`);
  }

  if (!CONFIRMED) {
    console.log("\nDry run only. Re-run with --yes to delete these rows.");
    return;
  }

  // One atomic batch: either every table is emptied or nothing changes.
  // Ordering satisfies foreign keys, including the cyclic fallback case.
  await client.batch(
    order.map((name) => `delete from "${name}"`),
    "write",
  );

  const after = await Promise.all((await listTables()).map(describe));
  const leftovers = after.filter((table) => table.rows > 0);
  if (leftovers.length > 0) {
    throw new Error(
      `Tables still contain rows: ${leftovers
        .map((table) => `${table.name}=${table.rows}`)
        .join(", ")}`,
    );
  }
  console.log(`\nDeleted ${totalRows} rows. Schema and migrations preserved.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    database?.client.close();
  });
