/**
 * Apply the embedded additive migrations to the cloud database.
 *
 * This is intentionally a separate, explicit step. The API never creates or
 * resets a schema at request time; a production deploy runs this once after
 * the Turso credentials are configured.
 *
 * Migrations are applied idempotently. The original Turso database predates the
 * migration-tracking table, so each statement is checked against the live
 * schema (table/index/column) before it runs. A legacy database therefore keeps
 * its data and only receives the genuinely new objects.
 */
import type { Client } from "@libsql/client";

import { MIGRATIONS } from "../src/lib/db/migrations.generated";

const TRACKING_TABLE = `create table if not exists cricket_migrations (
  tag text primary key not null,
  applied_at integer not null
)`;

const CREATE_TABLE = /^\s*create\s+table\s+(?:if\s+not\s+exists\s+)?[`"]?([\w]+)[`"]?/i;
const CREATE_INDEX =
  /^\s*create\s+(?:unique\s+)?index\s+(?:if\s+not\s+exists\s+)?[`"]?([\w]+)[`"]?/i;
const ADD_COLUMN =
  /^\s*alter\s+table\s+[`"]?([\w]+)[`"]?\s+add\s+(?:column\s+)?[`"]?([\w]+)[`"]?/i;

async function scalar(client: Client, sql: string): Promise<number> {
  const result = await client.execute(sql);
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return Number(row?.count ?? row?.value ?? 0);
}

async function objectExists(
  client: Client,
  type: "table" | "index",
  name: string,
): Promise<boolean> {
  const count = await scalar(
    client,
    `select count(*) as count from sqlite_master where type = '${type}' and name = '${name.replace(/'/g, "''")}'`,
  );
  return count > 0;
}

async function columnExists(
  client: Client,
  table: string,
  column: string,
): Promise<boolean> {
  const result = await client.execute(
    `pragma table_info("${table.replace(/"/g, '""')}")`,
  );
  return result.rows.some(
    (row) =>
      String((row as unknown as Record<string, unknown>).name).toLowerCase() ===
      column.toLowerCase(),
  );
}

async function shouldSkip(client: Client, sql: string): Promise<boolean> {
  const table = CREATE_TABLE.exec(sql);
  if (table) return objectExists(client, "table", table[1]);

  const index = CREATE_INDEX.exec(sql);
  if (index) return objectExists(client, "index", index[1]);

  const column = ADD_COLUMN.exec(sql);
  if (column) return columnExists(client, column[1], column[2]);

  return false;
}

export async function runCloudMigrations(client: Client): Promise<string[]> {
  await client.execute(TRACKING_TABLE);

  const appliedRows = await client.execute("select tag from cricket_migrations");
  const applied = new Set(
    appliedRows.rows.map((row) =>
      String((row as unknown as Record<string, unknown>).tag),
    ),
  );

  const ran: string[] = [];
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.tag)) continue;

    for (const sql of migration.statements) {
      if (await shouldSkip(client, sql)) continue;
      await client.execute(sql);
    }

    await client.execute({
      sql: "insert or ignore into cricket_migrations (tag, applied_at) values (?, ?)",
      args: [migration.tag, migration.when],
    });
    applied.add(migration.tag);
    ran.push(migration.tag);
  }
  return ran;
}
