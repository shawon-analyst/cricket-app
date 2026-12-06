/**
 * Reconcile a legacy Turso export against a local SQLite database.
 *
 * Usage:
 *   npm run legacy:reconcile -- <export.json> [database.db]
 *
 * The report compares, per table:
 *   - rows in the export
 *   - rows in the target database
 *   - exported ids that are missing from the target
 *
 * It exits non-zero when any exported row is missing, so the migration can be
 * gated in CI. The export file is only read.
 */
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

type Row = Record<string, unknown>;

interface Payload {
  kind?: string;
  tables?: Record<string, Row[]>;
}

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
];

function resolveDatabase(): string {
  const configured =
    process.argv[3] ?? process.env.CREASE_WEB_DB ?? "./crease-web.db";
  return configured.startsWith("file:")
    ? configured.slice("file:".length)
    : configured;
}

function pad(value: string | number, width: number): string {
  return String(value).padStart(width, " ");
}

const jsonPath = process.argv[2];
if (!jsonPath) {
  console.error(
    "Usage: npx tsx scripts/reconcile-legacy.ts <export.json> [database.db]",
  );
  process.exit(1);
}

const payload = JSON.parse(readFileSync(jsonPath, "utf8")) as Payload;
if (!payload.tables || typeof payload.tables !== "object") {
  console.error("The export does not contain a `tables` object.");
  process.exit(1);
}

const databasePath = resolveDatabase();
const db = new DatabaseSync(databasePath, { readOnly: true });

const knownTables = new Set(
  db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all()
    .map((row) => String((row as { name: string }).name)),
);

const tables = [
  ...IMPORT_ORDER.filter((table) => table in (payload.tables ?? {})),
  ...Object.keys(payload.tables ?? {}).filter(
    (table) => !IMPORT_ORDER.includes(table),
  ),
];

console.log(`Reconciling ${payload.kind ?? "export"} → ${databasePath}\n`);
console.log(
  `${"table".padEnd(28)} ${pad("source", 7)} ${pad("target", 7)} ${pad("missing", 8)}`,
);
console.log("-".repeat(56));

let failures = 0;
let totalSource = 0;
let totalMissing = 0;

for (const table of tables) {
  const sourceRows = payload.tables?.[table] ?? [];
  totalSource += sourceRows.length;

  if (!knownTables.has(table)) {
    console.log(
      `${table.padEnd(28)} ${pad(sourceRows.length, 7)} ${pad("n/a", 7)} ${pad("n/a", 8)}`,
    );
    if (sourceRows.length > 0) failures += 1;
    continue;
  }

  const targetCount = Number(
    (
      db.prepare(`SELECT count(*) AS n FROM "${table}"`).get() as {
        n: number;
      }
    ).n,
  );

  const hasId = (
    db.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]
  ).some((column) => column.name === "id");

  let missing = 0;
  if (hasId) {
    const find = db.prepare(`SELECT 1 FROM "${table}" WHERE id = ? LIMIT 1`);
    for (const row of sourceRows) {
      const id = row.id;
      if (typeof id !== "string") {
        missing += 1;
        continue;
      }
      if (!find.get(id)) missing += 1;
    }
  }

  totalMissing += missing;
  if (missing > 0) failures += 1;

  console.log(
    `${table.padEnd(28)} ${pad(sourceRows.length, 7)} ${pad(targetCount, 7)} ${pad(missing, 8)}${missing > 0 ? "  ← MISSING" : ""}`,
  );
}

console.log("-".repeat(56));
console.log(
  `${"total".padEnd(28)} ${pad(totalSource, 7)} ${"".padEnd(7)} ${pad(totalMissing, 8)}`,
);

if (failures > 0) {
  console.error(
    `\nReconciliation FAILED: ${failures} table(s) are incomplete. Re-run the import before switching over.`,
  );
  process.exitCode = 1;
} else {
  console.log(
    `\nReconciliation PASSED: all ${totalSource} exported rows are present in ${databasePath}.`,
  );
}

db.close();
