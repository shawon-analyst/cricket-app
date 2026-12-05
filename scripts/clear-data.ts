/**
 * Delete every row from every application table, keeping the schema and the
 * migration history intact.
 *
 * Usage:
 *   npx tsx scripts/clear-data.ts            # dry run
 *   npx tsx scripts/clear-data.ts --yes      # actually delete
 *   npx tsx scripts/clear-data.ts --yes path/to/crease.db
 */
import { DatabaseSync } from "node:sqlite";

const args = process.argv.slice(2);
const confirmed = args.includes("--yes");
const positional = args.find((value) => !value.startsWith("--"));
const configured = positional ?? process.env.CREASE_WEB_DB ?? "./crease-web.db";
const path = configured.startsWith("file:") ? configured.slice("file:".length) : configured;

const db = new DatabaseSync(path);
const tables = (
  db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'cricket\\_%' ESCAPE '\\' ORDER BY name")
    .all() as { name: string }[]
).map((row) => row.name);

const counts = new Map<string, number>();
for (const table of tables) {
  const count = db
    .prepare(`SELECT count(*) AS count FROM "${table.replace(/"/g, '""')}"`)
    .get() as { count: number };
  counts.set(table, count.count);
}

console.log(`Database: ${path}`);
console.log(`Tables to clear (${tables.length}):`);
let total = 0;
for (const table of tables) {
  const count = counts.get(table) ?? 0;
  total += count;
  console.log(`  - ${table}: ${count} rows`);
}
console.log(`Total rows: ${total}`);

if (!confirmed) {
  console.log("\nDry run. Re-run with --yes to delete these rows.");
  db.close();
  process.exit(0);
}

db.exec("PRAGMA foreign_keys = OFF");
db.exec("BEGIN IMMEDIATE");
try {
  for (const table of tables) {
    db.prepare(`DELETE FROM "${table.replace(/"/g, '""')}"`).run();
  }
  db.exec("COMMIT");
} catch (error) {
  db.exec("ROLLBACK");
  throw error;
} finally {
  db.exec("PRAGMA foreign_keys = ON");
}
db.exec("VACUUM");
console.log("All application rows deleted. Schema and migration history kept.");
db.close();
