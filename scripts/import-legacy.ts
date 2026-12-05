/**
 * Import a CREASE JSON export (native, account, match, or legacy Turso) into a
 * local SQLite file without going through the UI.
 *
 * The source JSON is only read. Rows are inserted with `INSERT OR REPLACE` in
 * dependency order inside a single transaction, exactly like the Rust importer
 * used by the packaged application. Columns are filtered against the real
 * table schema, so extra keys in an old export are ignored rather than written.
 *
 * Usage:
 *   npx tsx scripts/import-legacy.ts <export.json> [database.db]
 *
 * Default database: CREASE_WEB_DB or ./crease-web.db
 */
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { MIGRATIONS } from "../src/lib/db/migrations.generated";

const IMPORT_ORDER = [
  "cricket_users",
  "cricket_sessions",
  "cricket_teams",
  "cricket_players",
  "cricket_matches",
  "cricket_match_teams",
  "cricket_match_players",
  "cricket_innings",
  "cricket_deliveries",
  "cricket_match_events",
  "cricket_audit_logs",
  "cricket_match_permissions",
] as const;

type Row = Record<string, unknown>;

function resolveDatabase(): string {
  const configured = process.argv[3] ?? process.env.CREASE_WEB_DB ?? "./crease-web.db";
  return configured.startsWith("file:") ? configured.slice("file:".length) : configured;
}

function ensureSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS cricket_migrations (
      tag text PRIMARY KEY NOT NULL,
      applied_at integer NOT NULL
    )
  `);
  const applied = new Set(
    (db.prepare("SELECT tag FROM cricket_migrations").all() as { tag: string }[]).map(
      (row) => row.tag,
    ),
  );
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.tag)) continue;
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const statement of migration.statements) db.exec(statement);
      db.prepare("INSERT INTO cricket_migrations (tag, applied_at) VALUES (?, ?)").run(
        migration.tag,
        migration.when,
      );
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
}

function normalise(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "bigint") return Number(value);
  if (value instanceof Date) return value.getTime();
  if (typeof value === "object") return JSON.stringify(value);
  return value;
}

const jsonPath = process.argv[2];
if (!jsonPath) {
  console.error("Usage: npx tsx scripts/import-legacy.ts <export.json> [database.db]");
  process.exit(1);
}

const payload = JSON.parse(readFileSync(jsonPath, "utf8")) as {
  kind?: string;
  tables?: Record<string, Row[]>;
};
if (!payload.tables || typeof payload.tables !== "object") {
  console.error("The file does not contain a `tables` object.");
  process.exit(1);
}

const databasePath = resolveDatabase();
const db = new DatabaseSync(databasePath);
db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");
ensureSchema(db);

const known = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => String((row as { name: string }).name)));
const unknown = Object.keys(payload.tables).filter((table) => !known.has(table));
if (unknown.length > 0) {
  console.log(`Skipping tables that do not exist in this schema: ${unknown.join(", ")}`);
}

let total = 0;
db.exec("BEGIN IMMEDIATE");
try {
  for (const table of IMPORT_ORDER) {
    const rows = payload.tables[table];
    if (!Array.isArray(rows) || rows.length === 0) continue;
    const columns = new Set(
      db.prepare(`PRAGMA table_info("${table}")`).all().map((row) => String((row as { name: string }).name)),
    );
    let inserted = 0;
    for (const row of rows) {
      const keys = Object.keys(row).filter((key) => columns.has(key));
      if (keys.length === 0) continue;
      const placeholders = keys.map(() => "?").join(", ");
      const sql = `INSERT OR REPLACE INTO "${table}" (${keys.map((key) => `"${key}"`).join(", ")}) VALUES (${placeholders})`;
      db.prepare(sql).run(...(keys.map((key) => normalise(row[key])) as never[]));
      inserted += 1;
    }
    total += inserted;
    console.log(`  - ${table}: ${inserted}/${rows.length} rows`);
  }
  db.exec("COMMIT");
} catch (error) {
  db.exec("ROLLBACK");
  throw error;
}

console.log(`\nImported ${total} rows from ${payload.kind ?? "export"} into ${databasePath}.`);
console.log("The source file was not modified.");
db.close();
