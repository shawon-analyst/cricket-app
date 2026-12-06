import { getExecutor, type RawDbExecutor } from "./executor";
import { MIGRATIONS } from "./migrations.generated";

const TRACKING_TABLE = `
  CREATE TABLE IF NOT EXISTS cricket_migrations (
    tag text PRIMARY KEY NOT NULL,
    applied_at integer NOT NULL
  )
`;

const CREATE_TABLE =
  /^\s*create\s+table\s+(?:if\s+not\s+exists\s+)?[`"]?([\w]+)[`"]?/i;
const CREATE_INDEX =
  /^\s*create\s+(?:unique\s+)?index\s+(?:if\s+not\s+exists\s+)?[`"]?([\w]+)[`"]?/i;
const ADD_COLUMN =
  /^\s*alter\s+table\s+[`"]?([\w]+)[`"]?\s+add\s+(?:column\s+)?[`"]?([\w]+)[`"]?/i;

function cell(row: unknown, index: number, key: string): string {
  if (Array.isArray(row)) return String(row[index]);
  return String((row as Record<string, unknown>)[key]);
}

async function objectExists(
  executor: RawDbExecutor,
  type: "table" | "index",
  name: string,
): Promise<boolean> {
  const result = await executor(
    "SELECT name FROM sqlite_master WHERE type = ? AND name = ? LIMIT 1",
    [type, name],
    "all",
  );
  return result.rows.length > 0;
}

async function columnExists(
  executor: RawDbExecutor,
  table: string,
  column: string,
): Promise<boolean> {
  const result = await executor(`PRAGMA table_info("${table}")`, [], "all");
  return result.rows.some(
    (row) => cell(row, 1, "name").toLowerCase() === column.toLowerCase(),
  );
}

/**
 * An existing device may already have some of the schema (an earlier build, an
 * imported legacy database, or a partially applied migration). Each statement
 * is checked against the live schema before it runs, so additive migrations can
 * be applied safely to a database that is already populated.
 */
async function shouldSkip(
  executor: RawDbExecutor,
  sql: string,
): Promise<boolean> {
  const table = CREATE_TABLE.exec(sql);
  if (table) return objectExists(executor, "table", table[1]);

  const index = CREATE_INDEX.exec(sql);
  if (index) return objectExists(executor, "index", index[1]);

  const column = ADD_COLUMN.exec(sql);
  if (column) return columnExists(executor, column[1], column[2]);

  return false;
}

/**
 * Apply the embedded migrations with a caller-supplied transport. Exported so
 * the upgrade path can be tested against a real SQLite file.
 */
export async function applyMigrations(executor: RawDbExecutor): Promise<void> {
  await executor(TRACKING_TABLE, [], "run");

  const appliedResult = await executor(
    "SELECT tag FROM cricket_migrations",
    [],
    "all",
  );
  const applied = new Set(
    appliedResult.rows.map((row) => cell(row, 0, "tag")),
  );

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.tag)) continue;
    await executor("BEGIN IMMEDIATE", [], "run");
    try {
      for (const statement of migration.statements) {
        if (await shouldSkip(executor, statement)) continue;
        await executor(statement, [], "run");
      }
      await executor(
        "INSERT INTO cricket_migrations (tag, applied_at) VALUES (?, ?)",
        [migration.tag, migration.when],
        "run",
      );
      await executor("COMMIT", [], "run");
    } catch (error) {
      try {
        await executor("ROLLBACK", [], "run");
      } catch {
        // The original failure is the useful one.
      }
      throw error;
    }
  }
}

/**
 * Apply the Drizzle migrations to the device database.
 *
 * The SQL is embedded at build time, so the packaged application and the
 * browser preview run exactly the same statements. Migrations are additive and
 * idempotent: an existing database is upgraded in place instead of being
 * recreated, so updating the app never resets a user's data.
 */
export async function runMigrations(): Promise<void> {
  await applyMigrations(await getExecutor());
}

export async function appliedMigrations(): Promise<string[]> {
  const executor = await getExecutor();
  try {
    const result = await executor(
      "SELECT tag FROM cricket_migrations ORDER BY applied_at",
      [],
      "all",
    );
    return result.rows.map((row) => cell(row, 0, "tag"));
  } catch {
    return [];
  }
}
