/**
 * End-to-end self-test for the cloud API against a throwaway libSQL file.
 *
 * It exercises the same router Vercel runs: registration, login, snapshot
 * push/pull, per-account isolation, public live scores and cross-account
 * injection attempts. No network or production credentials are used.
 *
 * Usage:
 *   npm run cloud:selftest
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "crease-cloud-"));
const dbPath = path.join(dir, "cloud.db").replace(/\\/g, "/");
process.env.TURSO_DATABASE_URL = `file:${dbPath}`;
process.env.TURSO_AUTH_TOKEN = "";
process.env.CLOUD_ALLOWED_ORIGINS = "http://localhost:5173";

const ORIGIN = "http://localhost:5173";
const results: string[] = [];

function check(name: string) {
  results.push(name);
  console.log(`  ✓ ${name}`);
}

interface ApiResult {
  status: number;
  json: unknown;
}

async function api(
  pathname: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    origin?: string;
  } = {},
): Promise<ApiResult> {
  const headers: Record<string, string> = {
    origin: options.origin ?? ORIGIN,
  };
  if (options.body !== undefined) headers["content-type"] = "application/json";
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  const response = await handleCloudRequest(
    new Request(`${ORIGIN}${pathname}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    }),
  );
  const text = await response.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: response.status, json };
}

type Json = Record<string, any>;

let handleCloudRequest: (request: Request) => Promise<Response>;
let client: { close: () => void; execute: (q: unknown) => Promise<unknown> };
let resetCloudConnection: () => void;

async function main() {
  const { createClient } = await import("@libsql/client");
  const migrate = await import("../server/migrate");
  const router = await import("../server/router");
  const dbModule = await import("../server/db");

  handleCloudRequest = router.handleCloudRequest;
  resetCloudConnection = dbModule.resetCloudConnection;
  client = createClient({
    url: process.env.TURSO_DATABASE_URL!,
    intMode: "number",
  }) as never;

  const ran = await migrate.runCloudMigrations(client as never);
  check(`schema migrated (${ran.length} migration steps)`);

  const health = await api("/api/health");
  assert.equal(health.status, 200);
  assert.equal((health.json as Json).ok, true);
  check("health endpoint responds");

  const registerA = await api("/api/auth/register", {
    method: "POST",
    body: {
      name: "Alpha Scorer",
      email: "alpha@example.com",
      password: "correct-horse-1",
      confirmPassword: "correct-horse-1",
    },
  });
  assert.equal(registerA.status, 201, JSON.stringify(registerA.json));
  const tokenA = (registerA.json as Json).token as string;
  const userA = (registerA.json as Json).user as Json;
  assert.ok(tokenA && userA.id);
  check("account registration returns a session");

  const duplicate = await api("/api/auth/register", {
    method: "POST",
    body: {
      name: "Alpha Again",
      email: "alpha@example.com",
      password: "correct-horse-1",
      confirmPassword: "correct-horse-1",
    },
  });
  assert.equal(duplicate.status, 409);
  check("duplicate email is rejected");

  const badLogin = await api("/api/auth/login", {
    method: "POST",
    body: { email: "alpha@example.com", password: "wrong-password" },
  });
  assert.equal(badLogin.status, 401);
  check("wrong password is rejected");

  const login = await api("/api/auth/login", {
    method: "POST",
    body: { email: "alpha@example.com", password: "correct-horse-1" },
  });
  assert.equal(login.status, 200, JSON.stringify(login.json));
  check("login works after registration");

  const me = await api("/api/auth/me", { token: tokenA });
  assert.equal(me.status, 200);
  assert.equal((me.json as Json).user.email, "alpha@example.com");
  check("bearer session resolves the account");

  const now = Date.now();
  const teamA = {
    id: randomUUID(),
    name: "Alpha XI",
    short_name: "ALP",
    primary_color: "#B8F34A",
    secondary_color: "#111C2E",
    created_by: userA.id,
    created_at: now,
    updated_at: now,
  };
  const teamB = {
    id: randomUUID(),
    name: "Bravo XI",
    short_name: "BRV",
    primary_color: "#4AC3F3",
    secondary_color: "#111C2E",
    created_by: userA.id,
    created_at: now,
    updated_at: now,
  };
  const match = {
    id: randomUUID(),
    share_code: "SELFT01",
    title: "Cloud self-test",
    format: "T20",
    match_date: "2026-12-05",
    venue: "Self Test Oval",
    home_team_id: teamA.id,
    away_team_id: teamB.id,
    total_innings: 2,
    innings_per_team: 1,
    balls_per_over: 6,
    max_wickets: 10,
    max_days: 1,
    rules: {},
    status: "live",
    created_by: userA.id,
    created_at: now,
    updated_at: now,
  };
  const innings = {
    id: randomUUID(),
    match_id: match.id,
    innings_number: 1,
    batting_team_id: teamA.id,
    bowling_team_id: teamB.id,
    status: "in_progress",
    total_runs: 0,
    wickets: 0,
    legal_balls: 0,
    created_at: now,
    updated_at: now,
  };
  const matchTeams = [
    {
      id: randomUUID(),
      match_id: match.id,
      team_id: teamA.id,
      side: "home",
      name: teamA.name,
      short_name: teamA.short_name,
      primary_color: teamA.primary_color,
      secondary_color: teamA.secondary_color,
      created_at: now,
      updated_at: now,
    },
    {
      id: randomUUID(),
      match_id: match.id,
      team_id: teamB.id,
      side: "away",
      name: teamB.name,
      short_name: teamB.short_name,
      primary_color: teamB.primary_color,
      secondary_color: teamB.secondary_color,
      created_at: now,
      updated_at: now,
    },
  ];

  const push = await api("/api/sync/push", {
    method: "POST",
    token: tokenA,
    body: {
      snapshot: {
        kind: "crease-snapshot",
        version: 1,
        serverTime: now,
        userId: userA.id,
        tables: {
          cricket_teams: [teamA, teamB],
          cricket_players: [],
          cricket_matches: [match],
          cricket_match_teams: matchTeams,
          cricket_match_players: [],
          cricket_innings: [innings],
          cricket_deliveries: [],
          cricket_match_events: [],
          cricket_audit_logs: [],
          cricket_match_permissions: [],
        },
      },
    },
  });
  assert.equal(push.status, 200, JSON.stringify(push.json));
  check("snapshot push accepts owned rows");

  const pull = await api("/api/sync/pull", { token: tokenA });
  assert.equal(pull.status, 200);
  const snapshot = (pull.json as Json).snapshot as Json;
  assert.equal(snapshot.tables.cricket_matches.length, 1);
  assert.equal(snapshot.tables.cricket_match_teams.length, 2);
  assert.equal(snapshot.tables.cricket_innings.length, 1);
  check("snapshot pull returns the canonical rows");

  const listA = await api("/api/cloud/matches", { token: tokenA });
  assert.equal(listA.status, 200);
  assert.equal((listA.json as Json).matches.length, 1);
  check("owner lists their match");

  const detailA = await api(`/api/cloud/matches/${match.id}`, { token: tokenA });
  assert.equal(detailA.status, 200);
  assert.equal((detailA.json as Json).state.match.id, match.id);
  check("owner can load match state");

  const publicMatch = await api("/api/public/matches/SELFT01");
  assert.equal(publicMatch.status, 200);
  assert.equal((publicMatch.json as Json).state.match.id, match.id);
  check("public share code loads the live match");

  const registerB = await api("/api/auth/register", {
    method: "POST",
    body: {
      name: "Bravo Scorer",
      email: "bravo@example.com",
      password: "correct-horse-2",
      confirmPassword: "correct-horse-2",
    },
  });
  assert.equal(registerB.status, 201, JSON.stringify(registerB.json));
  const tokenB = (registerB.json as Json).token as string;

  const listB = await api("/api/cloud/matches", { token: tokenB });
  assert.equal(listB.status, 200);
  assert.equal((listB.json as Json).matches.length, 0);
  check("a second account sees an empty history");

  const detailB = await api(`/api/cloud/matches/${match.id}`, { token: tokenB });
  assert.equal(detailB.status, 404);
  check("a second account cannot read another match");

  // Attempt to attach a second innings to the other account's match.
  const injection = await api("/api/sync/push", {
    method: "POST",
    token: tokenB,
    body: {
      snapshot: {
        kind: "crease-snapshot",
        version: 1,
        serverTime: now,
        userId: "spoofed",
        tables: {
          cricket_teams: [],
          cricket_players: [],
          cricket_matches: [
            { ...match, title: "Hijacked", created_by: userA.id, updated_at: now + 1 },
          ],
          cricket_match_teams: [],
          cricket_match_players: [],
          cricket_innings: [
            {
              ...innings,
              id: randomUUID(),
              innings_number: 2,
              created_at: now + 1,
              updated_at: now + 1,
            },
          ],
          cricket_deliveries: [],
          cricket_match_events: [],
          cricket_audit_logs: [],
          cricket_match_permissions: [],
        },
      },
    },
  });
  assert.equal(injection.status, 200, JSON.stringify(injection.json));

  const pullA = await api("/api/sync/pull", { token: tokenA });
  const afterInjection = (pullA.json as Json).snapshot as Json;
  assert.equal(afterInjection.tables.cricket_matches.length, 1);
  assert.equal(afterInjection.tables.cricket_matches[0].title, "Cloud self-test");
  assert.equal(afterInjection.tables.cricket_innings.length, 1);
  check("cross-account match and child rows are rejected");

  const logout = await api("/api/auth/logout", {
    method: "POST",
    token: tokenA,
  });
  assert.equal(logout.status, 200);
  const afterLogout = await api("/api/auth/me", { token: tokenA });
  assert.equal((afterLogout.json as Json).user, null);
  check("logout revokes the session");

  console.log(`\nCloud self-test passed (${results.length} checks).`);
}

main()
  .catch((error) => {
    console.error("\nCloud self-test FAILED");
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    try {
      client?.close();
    } catch {
      // ignore
    }
    try {
      resetCloudConnection?.();
    } catch {
      // ignore
    }
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows may still hold the WAL file briefly.
    }
  });
