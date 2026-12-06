import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterEach, describe, expect, it } from "vitest";

import type { RawDbExecutor } from "@/lib/db/executor";
import { applyMigrations } from "@/lib/db/migrate";
import { MIGRATIONS } from "@/lib/db/migrations.generated";

const dirs: string[] = [];
const databases: DatabaseSync[] = [];

afterEach(() => {
  for (const db of databases.splice(0)) {
    try {
      db.close();
    } catch {
      // already closed
    }
  }
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function openDatabase(): DatabaseSync {
  const dir = mkdtempSync(path.join(tmpdir(), "crease-migrate-"));
  dirs.push(dir);
  const db = new DatabaseSync(path.join(dir, "migrate.db"));
  databases.push(db);
  // The legacy upgrade test seeds a match-team row without parent rows.
  db.exec("PRAGMA foreign_keys = OFF");
  return db;
}

function executorFor(db: DatabaseSync): RawDbExecutor {
  return async (sql, params, method) => {
    if (/^\s*(begin|commit|rollback)\b/i.test(sql)) {
      db.exec(sql);
      return { rows: [] };
    }
    const statement = db.prepare(sql);
    if (method === "run") {
      statement.run(...(params as never[]));
      return { rows: [] };
    }
    if (method === "get") {
      const row = statement.get(...(params as never[]));
      return { rows: row ? [row] : [] };
    }
    return { rows: statement.all(...(params as never[])) };
  };
}

function tableNames(db: DatabaseSync): string[] {
  return (
    db
      .prepare("select name from sqlite_master where type = 'table'")
      .all() as { name: string }[]
  ).map((row) => row.name);
}

function columnNames(db: DatabaseSync, table: string): string[] {
  return (
    db.prepare(`pragma table_info("${table}")`).all() as { name: string }[]
  ).map((row) => row.name);
}

describe("device migrations", () => {
  it("creates the full schema on a fresh database", async () => {
    const db = openDatabase();
    await applyMigrations(executorFor(db));

    const tables = tableNames(db);
    expect(tables).toContain("cricket_sync_state");
    expect(tables).toContain("cricket_sync_queue");
    expect(tables).toContain("cricket_matches");
    expect(columnNames(db, "cricket_deliveries")).toContain("updated_at");
    expect(
      (
        db.prepare("select tag from cricket_migrations").all() as {
          tag: string;
        }[]
      ).map((row) => row.tag),
    ).toEqual(MIGRATIONS.map((migration) => migration.tag));
  });

  it("upgrades a legacy database in place without dropping data", async () => {
    const db = openDatabase();
    const executor = executorFor(db);

    // Build the pre-cloud schema (0000-0002) and record those migrations.
    db.exec(`create table cricket_migrations (
      tag text primary key not null,
      applied_at integer not null
    )`);
    for (const migration of MIGRATIONS.slice(0, 3)) {
      for (const statement of migration.statements) db.exec(statement);
      db.prepare(
        "insert into cricket_migrations (tag, applied_at) values (?, ?)",
      ).run(migration.tag, migration.when);
    }

    // An existing match-team row must survive and be backfilled.
    db.prepare(
      `insert into cricket_match_teams
         (id, match_id, team_id, side, name, short_name, primary_color, secondary_color, created_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      "mt-legacy",
      "match-legacy",
      "team-legacy",
      "home",
      "Legacy XI",
      "LEG",
      "#B8F34A",
      "#111C2E",
      1_700_000_000_000,
    );

    await applyMigrations(executor);

    const tables = tableNames(db);
    expect(tables).toContain("cricket_sync_state");
    expect(tables).toContain("cricket_sync_queue");

    for (const table of [
      "cricket_match_teams",
      "cricket_match_players",
      "cricket_match_events",
      "cricket_audit_logs",
      "cricket_match_permissions",
    ]) {
      expect(columnNames(db, table)).toContain("updated_at");
    }

    const row = db
      .prepare("select id, created_at, updated_at from cricket_match_teams")
      .get() as { id: string; created_at: number; updated_at: number };
    expect(row.id).toBe("mt-legacy");
    expect(row.updated_at).toBe(row.created_at);

    const tags = (
      db.prepare("select tag from cricket_migrations").all() as {
        tag: string;
      }[]
    ).map((entry) => entry.tag);
    expect(tags).toEqual(MIGRATIONS.map((migration) => migration.tag));
  });

  it("is safe to run twice", async () => {
    const db = openDatabase();
    await applyMigrations(executorFor(db));
    await expect(applyMigrations(executorFor(db))).resolves.toBeUndefined();
  });
});
