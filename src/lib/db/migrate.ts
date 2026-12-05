import { getExecutor } from "./executor";
import { MIGRATIONS } from "./migrations.generated";

const TRACKING_TABLE = `
  CREATE TABLE IF NOT EXISTS cricket_migrations (
    tag text PRIMARY KEY NOT NULL,
    applied_at integer NOT NULL
  )
`;

async function tableExists(name: string): Promise<boolean> {
  const executor = await getExecutor();
  const result = await executor(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1",
    [name],
    "all",
  );
  return result.rows.length > 0;
}

/**
 * Apply the Drizzle migrations to the device database.
 *
 * The SQL is embedded at build time, so the packaged application and the
 * browser preview run exactly the same statements. Migrations are additive and
 * idempotent: an existing database is baselined instead of being recreated, so
 * updating the app never resets a user's data.
 */
export async function runMigrations(): Promise<void> {
  const executor = await getExecutor();

  const legacySchema = await tableExists("cricket_users");
  await executor(TRACKING_TABLE, [], "run");

  const appliedResult = await executor(
    "SELECT tag FROM cricket_migrations",
    [],
    "all",
  );
  const applied = new Set(
    appliedResult.rows.map((row) =>
      String(Array.isArray(row) ? row[0] : (row as { tag?: unknown }).tag),
    ),
  );

  // A database created by an earlier build (or imported from the old Turso
  // workspace) already has the tables. Mark the migrations it must contain as
  // applied instead of trying to create the schema a second time.
  if (legacySchema && applied.size === 0) {
    for (const migration of MIGRATIONS) {
      await executor(
        "INSERT OR IGNORE INTO cricket_migrations (tag, applied_at) VALUES (?, ?)",
        [migration.tag, migration.when],
        "run",
      );
      applied.add(migration.tag);
    }
  }

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.tag)) continue;
    await executor("BEGIN IMMEDIATE", [], "run");
    try {
      for (const statement of migration.statements) {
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

export async function appliedMigrations(): Promise<string[]> {
  const executor = await getExecutor();
  try {
    const result = await executor(
      "SELECT tag FROM cricket_migrations ORDER BY applied_at",
      [],
      "all",
    );
    return result.rows.map((row) =>
      String(Array.isArray(row) ? row[0] : (row as { tag?: unknown }).tag),
    );
  } catch {
    return [];
  }
}
