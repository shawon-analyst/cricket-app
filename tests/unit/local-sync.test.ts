import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterEach, describe, expect, it } from "vitest";

import {
  applyLocalSnapshot,
  exportLocalSnapshot,
} from "@/lib/cloud/sync";
import { MIGRATIONS } from "@/lib/db/migrations.generated";
import type { RawDbExecutor } from "@/lib/db/executor";
import type { SyncSnapshot } from "@/lib/sync/tables";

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
  const dir = mkdtempSync(path.join(tmpdir(), "crease-sync-"));
  dirs.push(dir);
  const db = new DatabaseSync(path.join(dir, "sync.db"));
  databases.push(db);
  db.exec("PRAGMA foreign_keys = ON");
  for (const migration of MIGRATIONS) {
    for (const statement of migration.statements) db.exec(statement);
  }
  return db;
}

function seedUser(db: DatabaseSync, id: string, email: string, name: string) {
  insert(db, "cricket_users", {
    id,
    email,
    name,
    password_hash: "x",
    role: "scorer",
    is_active: 1,
    created_at: NOW,
    updated_at: NOW,
  });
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

function insert(db: DatabaseSync, table: string, row: Record<string, unknown>) {
  const keys = Object.keys(row);
  const sql = `insert into "${table}" (${keys
    .map((key) => `"${key}"`)
    .join(", ")}) values (${keys.map(() => "?").join(", ")})`;
  db.prepare(sql).run(...(Object.values(row) as never[]));
}

const NOW = Date.now();

function seed(db: DatabaseSync) {
  seedUser(db, "user-a", "a@example.com", "Alpha");
  seedUser(db, "user-b", "b@example.com", "Bravo");

  for (const [id, name, short, owner] of [
    ["team-a", "Alpha XI", "ALP", "user-a"],
    ["team-b", "Bravo XI", "BRV", "user-a"],
    ["team-other", "Other XI", "OTH", "user-b"],
  ]) {
    insert(db, "cricket_teams", {
      id,
      name,
      short_name: short,
      primary_color: "#B8F34A",
      secondary_color: "#111C2E",
      created_by: owner,
      created_at: NOW,
      updated_at: NOW,
    });
  }

  const baseMatch = {
    title: "Owned match",
    share_code: "SYNC01",
    format: "T20",
    match_date: "2026-12-05",
    venue: "Sync Oval",
    total_innings: 2,
    innings_per_team: 1,
    balls_per_over: 6,
    max_wickets: 10,
    max_days: 1,
    rules: "{}",
    status: "live",
    created_at: NOW,
    updated_at: NOW,
  };
  insert(db, "cricket_matches", {
    ...baseMatch,
    id: "match-a",
    home_team_id: "team-a",
    away_team_id: "team-b",
    created_by: "user-a",
  });
  insert(db, "cricket_matches", {
    ...baseMatch,
    id: "match-other",
    share_code: "SYNC02",
    title: "Other match",
    home_team_id: "team-other",
    away_team_id: "team-other",
    created_by: "user-b",
  });

  for (const [id, team, side] of [
    ["mt-a-home", "team-a", "home"],
    ["mt-a-away", "team-b", "away"],
  ] as const) {
    insert(db, "cricket_match_teams", {
      id,
      match_id: "match-a",
      team_id: team,
      side,
      name: team,
      short_name: team.slice(-3).toUpperCase(),
      primary_color: "#B8F34A",
      secondary_color: "#111C2E",
      created_at: NOW,
      updated_at: NOW,
    });
  }

  insert(db, "cricket_innings", {
    id: "inn-a",
    match_id: "match-a",
    innings_number: 1,
    batting_team_id: "team-a",
    bowling_team_id: "team-b",
    status: "in_progress",
    total_runs: 0,
    wickets: 0,
    legal_balls: 0,
    created_at: NOW,
    updated_at: NOW,
  });
}

describe("local snapshot sync", () => {
  it("exports only the account's rows", async () => {
    const db = openDatabase();
    seed(db);
    const snapshot = await exportLocalSnapshot("user-a", executorFor(db));

    expect(snapshot.tables.cricket_matches).toHaveLength(1);
    expect(snapshot.tables.cricket_matches[0].id).toBe("match-a");
    expect(snapshot.tables.cricket_teams).toHaveLength(2);
    expect(snapshot.tables.cricket_teams.map((row) => row.id)).not.toContain(
      "team-other",
    );
    expect(snapshot.tables.cricket_match_teams).toHaveLength(2);
    expect(snapshot.tables.cricket_innings).toHaveLength(1);
  });

  it("applies a canonical snapshot into a fresh database", async () => {
    const source = openDatabase();
    seed(source);
    const snapshot = await exportLocalSnapshot("user-a", executorFor(source));

    const target = openDatabase();
    seedUser(target, "user-a", "a@example.com", "Alpha");
    const applied = await applyLocalSnapshot(snapshot, executorFor(target));
    expect(applied).toBeGreaterThan(0);

    const matches = target
      .prepare("select id, title from cricket_matches order by id")
      .all() as { id: string; title: string }[];
    expect(matches).toEqual([{ id: "match-a", title: "Owned match" }]);
    expect(
      (
        target
          .prepare("select count(*) as n from cricket_match_teams")
          .get() as { n: number }
      ).n,
    ).toBe(2);
  });

  it("keeps the newer row when snapshots overlap", async () => {
    const source = openDatabase();
    seed(source);
    const snapshot = await exportLocalSnapshot("user-a", executorFor(source));

    const target = openDatabase();
    seedUser(target, "user-a", "a@example.com", "Alpha");
    await applyLocalSnapshot(snapshot, executorFor(target));

    const older: SyncSnapshot = structuredClone(snapshot);
    (older.tables.cricket_matches[0] as Record<string, unknown>).title =
      "Stale title";
    (older.tables.cricket_matches[0] as Record<string, unknown>).updated_at =
      NOW - 5_000;
    await applyLocalSnapshot(older, executorFor(target));
    expect(
      (
        target
          .prepare("select title from cricket_matches where id = 'match-a'")
          .get() as { title: string }
      ).title,
    ).toBe("Owned match");

    const newer: SyncSnapshot = structuredClone(snapshot);
    (newer.tables.cricket_matches[0] as Record<string, unknown>).title =
      "Fresh title";
    (newer.tables.cricket_matches[0] as Record<string, unknown>).updated_at =
      NOW + 5_000;
    await applyLocalSnapshot(newer, executorFor(target));
    expect(
      (
        target
          .prepare("select title from cricket_matches where id = 'match-a'")
          .get() as { title: string }
      ).title,
    ).toBe("Fresh title");
  });
});
