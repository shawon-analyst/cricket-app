/**
 * Apply the embedded Drizzle migrations to a local SQLite file.
 *
 * Usage: npx tsx scripts/migrate.ts [path]
 * Default path: ./crease-web.db (or CREASE_WEB_DB).
 *
 * This is a convenience for diagnostics and CI. The packaged application runs
 * the same migration module on first boot.
 */
import { DatabaseSync } from "node:sqlite";
import { MIGRATIONS } from "../src/lib/db/migrations.generated";

function resolvePath(): string {
  const configured = process.argv[2] ?? process.env.CREASE_WEB_DB ?? "./crease-web.db";
  return configured.startsWith("file:") ? configured.slice("file:".length) : configured;
}

const path = resolvePath();
const db = new DatabaseSync(path);
db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");
db.exec("PRAGMA busy_timeout = 5000");

db.exec(`
  CREATE TABLE IF NOT EXISTS cricket_migrations (
    tag text PRIMARY KEY NOT NULL,
    applied_at integer NOT NULL
  )
`);

const tableCount = db
  .prepare("SELECT count(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'cricket_users'")
  .get() as { count: number };
const appliedRows = db
  .prepare("SELECT tag FROM cricket_migrations")
  .all() as { tag: string }[];
const applied = new Set(appliedRows.map((row) => row.tag));

if (tableCount.count > 0 && applied.size === 0) {
  const mark = db.prepare(
    "INSERT OR IGNORE INTO cricket_migrations (tag, applied_at) VALUES (?, ?)",
  );
  for (const migration of MIGRATIONS) {
    mark.run(migration.tag, migration.when);
    applied.add(migration.tag);
  }
  console.log("Existing schema detected; migrations baselined.");
}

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

console.log(`Migrations applied to ${path}.`);
db.close();
