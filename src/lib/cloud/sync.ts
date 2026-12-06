/**
 * Local ↔ cloud synchronisation.
 *
 * The native app's SQLite file is the working store. Sync is a full snapshot in
 * both directions: the device pushes every row it owns and receives the merged
 * canonical snapshot back. The server merges per row with last-write-wins on
 * `updated_at`, and always derives ownership from the signed-in account.
 *
 * This module is native-only. The public web app talks to the same API through
 * `client.ts` and never opens a local database.
 */
import { and, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { syncState } from "@/lib/db/schema";
import { getExecutor, type RawDbExecutor } from "@/lib/db/executor";
import {
  SYNC_INSERT_ORDER,
  SYNC_TABLE_COLUMNS,
  type SyncRow,
  type SyncSnapshot,
  type SyncTable,
} from "@/lib/sync/tables";
import { cloudPull, cloudPush } from "./client";
import { getCloudSession } from "./session";

const DEVICE_KEY = "crease.device.id";

export type SyncStatus = "idle" | "syncing" | "synced" | "offline" | "error";

export interface SyncResult {
  status: SyncStatus;
  pushed: number;
  pulled: number;
  at: number;
  message?: string;
}

function deviceId(): string {
  if (typeof window === "undefined") return "server";
  try {
    const store = window.localStorage;
    const existing = store.getItem(DEVICE_KEY);
    if (existing) return existing;
    const created = crypto.randomUUID();
    store.setItem(DEVICE_KEY, created);
    return created;
  } catch {
    return "unknown";
  }
}

async function rows(
  executor: RawDbExecutor,
  sql: string,
  params: unknown[] = [],
): Promise<SyncRow[]> {
  const result = await executor(sql, params, "all");
  return result.rows as SyncRow[];
}

function normaliseValue(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "bigint") return Number(value);
  if (value instanceof Date) return value.getTime();
  if (typeof value === "object") return JSON.stringify(value);
  return value;
}

function placeholders(values: unknown[]): string {
  return values.map(() => "?").join(", ");
}

/**
 * Read every row the signed-in account owns from the local database.
 */
export async function exportLocalSnapshot(
  userId: string,
  executor?: RawDbExecutor,
): Promise<SyncSnapshot> {
  const run = executor ?? (await getExecutor());
  const q = (sql: string, params: unknown[] = []) => rows(run, sql, params);

  const matchRows = await q(
    "select * from cricket_matches where created_by = ?",
    [userId],
  );
  const matchIds = matchRows.map((row) => String(row.id));
  const matchScope =
    matchIds.length > 0
      ? `match_id in (${placeholders(matchIds)})`
      : "0 = 1";

  const [
    teamRows,
    playerRows,
    matchTeams,
    matchPlayers,
    inningsRows,
    deliveryRows,
    eventRows,
    auditRows,
    permissionRows,
  ] = await Promise.all([
    q(
      `select * from cricket_teams
        where created_by = ?
           or id in (select home_team_id from cricket_matches where created_by = ?)
           or id in (select away_team_id from cricket_matches where created_by = ?)
           or id in (select toss_winner_team_id from cricket_matches where created_by = ?)
           or id in (select winner_team_id from cricket_matches where created_by = ?)`,
      [userId, userId, userId, userId, userId],
    ),
    q(
      `select * from cricket_players
        where created_by = ?
           or id in (
             select player_id from cricket_match_players
              where match_id in (select id from cricket_matches where created_by = ?)
           )`,
      [userId, userId],
    ),
    q(`select * from cricket_match_teams where ${matchScope}`, matchIds),
    q(`select * from cricket_match_players where ${matchScope}`, matchIds),
    q(`select * from cricket_innings where ${matchScope}`, matchIds),
    q(`select * from cricket_deliveries where ${matchScope}`, matchIds),
    q(`select * from cricket_match_events where ${matchScope}`, matchIds),
    q(`select * from cricket_audit_logs where ${matchScope}`, matchIds),
    q(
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
      cricket_teams: teamRows,
      cricket_players: playerRows,
      cricket_matches: matchRows,
      cricket_match_teams: matchTeams,
      cricket_match_players: matchPlayers,
      cricket_innings: inningsRows,
      cricket_deliveries: deliveryRows,
      cricket_match_events: eventRows,
      cricket_audit_logs: auditRows,
      cricket_match_permissions: permissionRows,
    },
  };
}

function upsertStatement(
  table: SyncTable,
  row: SyncRow,
): { sql: string; args: unknown[] } | null {
  if (typeof row.id !== "string" || row.id.length === 0) return null;
  const allowed = SYNC_TABLE_COLUMNS[table];
  if (!allowed) return null;
  const columns = allowed.filter((column) =>
    Object.prototype.hasOwnProperty.call(row, column),
  );
  if (!columns.includes("id")) return null;

  const values = columns.map((column) => normaliseValue(row[column]));
  const updates = columns
    .filter((column) => column !== "id")
    .map((column) => `"${column}" = excluded."${column}"`)
    .join(", ");
  const conflict = updates
    ? `on conflict("id") do update set ${updates}
       where excluded."updated_at" >= "${table}"."updated_at"`
    : `on conflict("id") do nothing`;

  return {
    sql: `insert into "${table}" (${columns
      .map((column) => `"${column}"`)
      .join(", ")}) values (${placeholders(values)}) ${conflict}`,
    args: values,
  };
}

/**
 * Merge a canonical snapshot into the local database. Statements run in one
 * transaction so a failed pull never leaves a half-applied match.
 */
export async function applyLocalSnapshot(
  snapshot: SyncSnapshot,
  executor?: RawDbExecutor,
): Promise<number> {
  const run = executor ?? (await getExecutor());
  let applied = 0;

  await run("begin", [], "run");
  try {
    for (const table of SYNC_INSERT_ORDER) {
      const incoming = snapshot.tables[table];
      if (!Array.isArray(incoming)) continue;
      for (const row of incoming as SyncRow[]) {
        const statement = upsertStatement(table, row);
        if (!statement) continue;
        await run(statement.sql, statement.args, "run");
        applied += 1;
      }
    }
    await run("commit", [], "run");
  } catch (error) {
    try {
      await run("rollback", [], "run");
    } catch {
      // Preserve the original failure.
    }
    throw error;
  }
  return applied;
}

function countRows(snapshot: SyncSnapshot): number {
  return Object.values(snapshot.tables).reduce(
    (total, list) => total + (Array.isArray(list) ? list.length : 0),
    0,
  );
}

async function recordSync(
  userId: string,
  result: Omit<SyncResult, "pushed" | "pulled"> & {
    pushed?: number;
    pulled?: number;
  },
): Promise<void> {
  const now = new Date();
  const pendingCount = result.status === "synced" ? 0 : 0;
  const values = {
    id: `${userId}:${deviceId()}`,
    userId,
    deviceId: deviceId(),
    lastSyncedAt: result.status === "synced" ? now : null,
    lastAttemptAt: now,
    status: result.status,
    message: result.message ?? null,
    pendingCount,
    updatedAt: now,
  };
  await db
    .insert(syncState)
    .values(values)
    .onConflictDoUpdate({
      target: syncState.id,
      set: {
        lastSyncedAt: values.lastSyncedAt,
        lastAttemptAt: values.lastAttemptAt,
        status: values.status,
        message: values.message,
        pendingCount: values.pendingCount,
        updatedAt: now,
      },
    });
}

export async function getSyncStatus(): Promise<{
  status: SyncStatus;
  lastSyncedAt: Date | null;
  message: string | null;
}> {
  const user = getCloudSession()?.user;
  if (!user) {
    return { status: "offline", lastSyncedAt: null, message: null };
  }
  const record = await db
    .select()
    .from(syncState)
    .where(and(eq(syncState.userId, user.id)))
    .limit(1);
  const row = record[0];
  return {
    status: row?.status ?? "idle",
    lastSyncedAt: row?.lastSyncedAt ?? null,
    message: row?.message ?? null,
  };
}

/**
 * Push the local workspace, merge the canonical cloud snapshot back, and
 * record the outcome. Safe to call repeatedly; a no-op without a cloud session.
 */
export async function syncNow(): Promise<SyncResult> {
  const session = getCloudSession();
  if (!session) {
    return { status: "offline", pushed: 0, pulled: 0, at: Date.now() };
  }
  const userId = session.user.id;

  try {
    const local = await exportLocalSnapshot(userId);
    const pushed = countRows(local);
    const result = await cloudPush(local);
    const pulled = await applyLocalSnapshot(result.snapshot);
    const at = Date.now();
    await recordSync(userId, { status: "synced", pushed, pulled, at });
    return { status: "synced", pushed, pulled, at };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync failed.";
    const at = Date.now();
    await recordSync(userId, { status: "error", message, at }).catch(() => {});
    return { status: "error", pushed: 0, pulled: 0, at, message };
  }
}

/** Download the cloud snapshot without uploading local changes first. */
export async function pullNow(): Promise<SyncResult> {
  const session = getCloudSession();
  if (!session) {
    return { status: "offline", pushed: 0, pulled: 0, at: Date.now() };
  }
  const userId = session.user.id;
  try {
    const snapshot = await cloudPull();
    const pulled = await applyLocalSnapshot(snapshot);
    const at = Date.now();
    await recordSync(userId, { status: "synced", pushed: 0, pulled, at });
    return { status: "synced", pushed: 0, pulled, at };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync failed.";
    const at = Date.now();
    await recordSync(userId, { status: "error", message, at }).catch(() => {});
    return { status: "error", pushed: 0, pulled: 0, at, message };
  }
}
