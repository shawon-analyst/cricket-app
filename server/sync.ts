import {
  SYNC_INSERT_ORDER,
  SYNC_JSON_COLUMNS,
  SYNC_MATCH_SCOPED_TABLES,
  SYNC_TABLE_COLUMNS,
  type SyncRow,
  type SyncSnapshot,
} from "../src/lib/sync/tables";
import { cloudClient } from "./db";
import { CloudError } from "./http";


type Row = SyncRow;
const TABLE_COLUMNS = SYNC_TABLE_COLUMNS;
const JSON_COLUMNS = SYNC_JSON_COLUMNS;
const MATCH_SCOPED_TABLES = SYNC_MATCH_SCOPED_TABLES;
const INSERT_ORDER = SYNC_INSERT_ORDER;

export type CloudSnapshot = SyncSnapshot;

function rowsOf(result: { rows: unknown[] }): Row[] {
  return result.rows as Row[];
}

async function query(sql: string, args: unknown[] = []): Promise<Row[]> {
  const result = await cloudClient.execute({ sql, args: args as never[] });
  return rowsOf(result);
}

/**
 * Export everything the account owns. Password hashes and session tokens are
 * deliberately excluded; the cloud user row is public profile data only.
 */
export async function exportSnapshot(userId: string): Promise<CloudSnapshot> {
  const userRows = await query(
    `select id, email, name, role, is_active, created_at, updated_at
       from cricket_users where id = ? limit 1`,
    [userId],
  );

  const matchRows = await query(
    "select * from cricket_matches where created_by = ?",
    [userId],
  );
  const matchIds = matchRows.map((row) => String(row.id));

  const matchScope =
    matchIds.length > 0
      ? `match_id in (${matchIds.map(() => "?").join(", ")})`
      : "0";

  const [teams, players, matchTeams, matchPlayers, innings, deliveries, events, audits, permissions] =
    await Promise.all([
      query(
        `select * from cricket_teams
          where created_by = ?
             or id in (select home_team_id from cricket_matches where created_by = ?)
             or id in (select away_team_id from cricket_matches where created_by = ?)
             or id in (select toss_winner_team_id from cricket_matches where created_by = ?)
             or id in (select winner_team_id from cricket_matches where created_by = ?)`,
        [userId, userId, userId, userId, userId],
      ),
      query(
        `select * from cricket_players
          where created_by = ?
             or id in (
               select player_id from cricket_match_players
                where match_id in (select id from cricket_matches where created_by = ?)
             )`,
        [userId, userId],
      ),
      query(`select * from cricket_match_teams where ${matchScope}`, matchIds),
      query(`select * from cricket_match_players where ${matchScope}`, matchIds),
      query(`select * from cricket_innings where ${matchScope}`, matchIds),
      query(`select * from cricket_deliveries where ${matchScope}`, matchIds),
      query(`select * from cricket_match_events where ${matchScope}`, matchIds),
      query(`select * from cricket_audit_logs where ${matchScope}`, matchIds),
      query(
        `select * from cricket_match_permissions where ${matchScope} and user_id = ?`,
        [...matchIds, userId],
      ),
    ]);

  return {
    kind: "crease-snapshot",
    version: 1,
    serverTime: Date.now(),
    userId,
    tables: {
      cricket_teams: teams,
      cricket_players: players,
      cricket_matches: matchRows,
      cricket_match_teams: matchTeams,
      cricket_match_players: matchPlayers,
      cricket_innings: innings,
      cricket_deliveries: deliveries,
      cricket_match_events: events,
      cricket_audit_logs: audits,
      cricket_match_permissions: permissions,
    },
    // Keep the user profile available to clients that want to verify identity.
    ...(userRows.length > 0 ? { user: userRows[0] } : {}),
  } as CloudSnapshot & { user?: Row };
}

function normaliseValue(column: string, value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "bigint") return Number(value);
  if (value instanceof Date) return value.getTime();
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  if (JSON_COLUMNS.has(column) && typeof value === "string") return value;
  return value;
}

function rowTimestamp(row: Row): number {
  const updated = Number(row.updated_at ?? 0);
  if (Number.isFinite(updated) && updated > 0) return updated;
  const created = Number(row.created_at ?? 0);
  if (Number.isFinite(created) && created > 0) return created;
  return Date.now();
}

function prepareRow(
  table: string,
  input: Row,
  userId: string,
): { columns: string[]; values: unknown[]; id: string } | null {
  const allowed = TABLE_COLUMNS[table];
  if (!allowed) return null;
  if (typeof input.id !== "string" || input.id.length < 8) return null;

  const row: Row = {};
  for (const column of allowed) {
    if (Object.prototype.hasOwnProperty.call(input, column)) {
      row[column] = input[column];
    }
  }

  if (table === "cricket_teams" || table === "cricket_players") {
    row.created_by = userId;
  }
  if (table === "cricket_matches") {
    row.created_by = userId;
    if (row.result_recorded_by) row.result_recorded_by = userId;
  }
  if (table === "cricket_match_permissions") {
    row.user_id = userId;
  }
  if (allowed.includes("updated_at")) {
    row.updated_at = rowTimestamp(input);
  }
  if (row.created_at === undefined || row.created_at === null) {
    row.created_at = row.updated_at ?? Date.now();
  }

  const columns = allowed.filter((column) =>
    Object.prototype.hasOwnProperty.call(row, column),
  );
  return {
    columns,
    values: columns.map((column) => normaliseValue(column, row[column])),
    id: input.id,
  };
}

function upsertStatement(
  table: string,
  prepared: { columns: string[]; values: unknown[] },
  guardOwnership: boolean,
): { sql: string; args: unknown[] } {
  const columns = prepared.columns;
  const placeholders = columns.map(() => "?").join(", ");
  const updates = columns
    .filter((column) => column !== "id")
    .map((column) => `"${column}" = excluded."${column}"`)
    .join(", ");
  const ownershipGuard = guardOwnership
    ? ` and ("${table}"."created_by" is null or "${table}"."created_by" = excluded."created_by")`
    : "";
  const sql = `insert into "${table}" (${columns
    .map((column) => `"${column}"`)
    .join(", ")}) values (${placeholders})
    on conflict("id") do update set ${updates}
    where excluded."updated_at" >= "${table}"."updated_at"${ownershipGuard}`;
  return { sql, args: prepared.values };
}

export interface MergeResult {
  snapshot: CloudSnapshot;
  applied: Record<string, number>;
}

/**
 * Merge a client snapshot into the account. Only rows belonging to the
 * authenticated user are accepted; every other row is ignored.
 */
export async function mergeSnapshot(
  userId: string,
  payload: unknown,
): Promise<MergeResult> {
  if (!payload || typeof payload !== "object") {
    throw new CloudError(400, "A sync snapshot is required.");
  }
  const body = payload as { tables?: unknown };
  if (!body.tables || typeof body.tables !== "object") {
    throw new CloudError(400, "The snapshot must contain a tables object.");
  }
  const tables = body.tables as Record<string, unknown>;

  const ownedMatches = new Set<string>(
    (
      await query("select id from cricket_matches where created_by = ?", [userId])
    ).map((row) => String(row.id)),
  );

  const applied: Record<string, number> = {};
  const tx = await cloudClient.transaction("write");
  try {
    for (const table of INSERT_ORDER) {
      const incoming = tables[table];
      if (!Array.isArray(incoming)) continue;
      applied[table] = 0;

      for (const raw of incoming as Row[]) {
        if (!raw || typeof raw !== "object") continue;
        if (
          MATCH_SCOPED_TABLES.has(table) &&
          !ownedMatches.has(String(raw.match_id ?? ""))
        ) {
          continue;
        }

        const prepared = prepareRow(table, raw, userId);
        if (!prepared) continue;
        const statement = upsertStatement(
          table,
          prepared,
          table === "cricket_teams" ||
            table === "cricket_players" ||
            table === "cricket_matches",
        );
        await tx.execute({
          sql: statement.sql,
          args: statement.args as never[],
        });
        applied[table] += 1;
      }

      if (table === "cricket_matches") {
        // Re-read ownership inside the transaction. Child rows are only
        // accepted for matches the account owns *after* the merge, which stops
        // a client from attaching deliveries to another account's match.
        const owned = await tx.execute({
          sql: "select id from cricket_matches where created_by = ?",
          args: [userId],
        });
        ownedMatches.clear();
        for (const row of owned.rows) {
          ownedMatches.add(String((row as unknown as Row).id));
        }
      }
    }
    await tx.commit();
  } catch (error) {
    try {
      await tx.rollback();
    } catch {
      // Preserve the original failure.
    }
    throw error;
  }

  return { snapshot: await exportSnapshot(userId), applied };
}

export function emptySnapshot(userId: string): CloudSnapshot {
  return {
    kind: "crease-snapshot",
    version: 1,
    serverTime: Date.now(),
    userId,
    tables: {
      cricket_teams: [],
      cricket_players: [],
      cricket_matches: [],
      cricket_match_teams: [],
      cricket_match_players: [],
      cricket_innings: [],
      cricket_deliveries: [],
      cricket_match_events: [],
      cricket_audit_logs: [],
      cricket_match_permissions: [],
    },
  };
}
