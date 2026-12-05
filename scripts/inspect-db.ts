/**
 * Inspect the local SQLite file used by the browser preview or a Tauri build.
 *
 * Usage: npx tsx scripts/inspect-db.ts [path]
 */
import { DatabaseSync } from "node:sqlite";

const configured = process.argv[2] ?? process.env.CREASE_WEB_DB ?? "./crease-web.db";
const path = configured.startsWith("file:") ? configured.slice("file:".length) : configured;

const db = new DatabaseSync(path, { readOnly: true });
const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
  .all() as { name: string }[];

console.log(`Database: ${path}`);
console.log(`Tables (${tables.length}):`);
for (const table of tables) {
  const count = db
    .prepare(`SELECT count(*) AS count FROM "${table.name.replace(/"/g, '""')}"`)
    .get() as { count: number };
  console.log(`  - ${table.name}: ${count.count} rows`);
}

const cricket = tables.filter((table) => table.name.startsWith("cricket_"));
console.log(`\nCricket tables (${cricket.length}).`);

for (const table of ["cricket_users", "cricket_matches", "cricket_deliveries"]) {
  if (!tables.some((entry) => entry.name === table)) continue;
  const rows = db
    .prepare(`SELECT * FROM "${table}" LIMIT 5`)
    .all() as Record<string, unknown>[];
  console.log(`\n${table} (first ${rows.length}):`);
  for (const row of rows) console.log(row);
}

db.close();
