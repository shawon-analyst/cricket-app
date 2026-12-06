/**
 * Production cross-device sync check.
 *
 * Talks to the deployed Vercel API over HTTPS and proves the promise the app
 * makes: score on one device, sign in on another, see the same private match.
 *
 *   device A  registers, pushes a full match snapshot (cookie session)
 *   device B  signs in fresh and pulls it back (bearer token, like the native app)
 *   account B registers and must see nothing, and must not be able to hijack
 *             device A's rows by reusing their ids
 *
 * Every account created here is deleted before the script exits.
 *
 * Usage:
 *   PROD_URL=https://your-app.vercel.app npm run prod:synccheck
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const base = (process.env.PROD_URL ?? "https://cricket-app-shawon.vercel.app").replace(
  /\/+$/,
  "",
);
const stamp = Date.now();
const password = "CorrectHorseBattery9!";

type Json = Record<string, unknown>;

interface ApiResult {
  status: number;
  json: Json;
  cookie: string | null;
  setCookie: string | null;
}

function firstCookie(setCookie: string | null): string | null {
  if (!setCookie) return null;
  const pair = setCookie.split(";")[0];
  return pair.includes("=") ? pair : null;
}

async function api(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string | null;
    cookie?: string | null;
  } = {},
): Promise<ApiResult> {
  const headers: Record<string, string> = { origin: base };
  if (options.body !== undefined) headers["content-type"] = "application/json";
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.cookie) headers.cookie = options.cookie;

  const response = await fetch(`${base}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(60_000),
  });
  const text = await response.text();
  let json: Json;
  try {
    json = text ? (JSON.parse(text) as Json) : {};
  } catch {
    throw new Error(`${options.method ?? "GET"} ${path} returned non-JSON: ${text.slice(0, 200)}`);
  }
  const setCookie = response.headers.getSetCookie?.()[0] ?? response.headers.get("set-cookie");
  return { status: response.status, json, cookie: firstCookie(setCookie), setCookie };
}

function check(label: string): void {
  console.log(`  \u2713 ${label}`);
}

const created: { email: string; password: string; token: string | null; cookie: string | null }[] = [];

async function register(name: string, email: string) {
  const result = await api("/api/auth/register", {
    method: "POST",
    body: { name, email, password, confirmPassword: password },
  });
  assert.equal(result.status, 201, `register ${email}: ${JSON.stringify(result.json)}`);
  const user = result.json.user as Json;
  assert.ok(user?.id, "registration returns a user");
  const token = (result.json.token as string | undefined) ?? null;
  assert.ok(token, "registration returns a bearer token");
  assert.match(result.setCookie ?? "", /HttpOnly/);
  assert.match(result.setCookie ?? "", /Secure/);
  created.push({ email, password, token, cookie: result.cookie });
  return { user, token: token!, cookie: result.cookie! };
}

async function cleanup(): Promise<void> {
  for (const account of created) {
    try {
      await api("/api/auth/account", {
        method: "DELETE",
        body: { password: account.password, confirmation: "DELETE" },
        token: account.token,
        cookie: account.cookie,
      });
    } catch (error) {
      console.warn(`  ! could not delete ${account.email}: ${(error as Error).message}`);
    }
  }
}

function buildSnapshot(userId: string) {
  const now = Date.now();
  const teamA = {
    id: randomUUID(),
    name: "Prod Alpha XI",
    short_name: "PAX",
    primary_color: "#B8F34A",
    secondary_color: "#111C2E",
    created_by: userId,
    created_at: now,
    updated_at: now,
  };
  const teamB = {
    id: randomUUID(),
    name: "Prod Bravo XI",
    short_name: "PBX",
    primary_color: "#4AC3F3",
    secondary_color: "#111C2E",
    created_by: userId,
    created_at: now,
    updated_at: now,
  };
  const playerA = {
    id: randomUUID(),
    team_id: teamA.id,
    full_name: "Prod Striker",
    role: "batter",
    batting_order: 1,
    is_active: 1,
    created_by: userId,
    created_at: now,
    updated_at: now,
  };
  const playerB = {
    id: randomUUID(),
    team_id: teamB.id,
    full_name: "Prod Bowler",
    role: "bowler",
    batting_order: 2,
    is_active: 1,
    created_by: userId,
    created_at: now,
    updated_at: now,
  };
  const match = {
    id: randomUUID(),
    share_code: `P${String(stamp).slice(-5)}`,
    title: "Production sync check",
    format: "T20",
    match_date: "2026-12-06",
    venue: "Production Oval",
    home_team_id: teamA.id,
    away_team_id: teamB.id,
    total_innings: 2,
    innings_per_team: 1,
    overs_per_innings: 20,
    balls_per_over: 6,
    max_wickets: 10,
    max_days: 1,
    rules: { prod: true },
    status: "live",
    created_by: userId,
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
    total_runs: 4,
    wickets: 0,
    legal_balls: 1,
    opening_striker_id: playerA.id,
    opening_non_striker_id: playerB.id,
    opening_bowler_id: playerB.id,
    current_striker_id: playerB.id,
    current_non_striker_id: playerA.id,
    current_bowler_id: playerB.id,
    created_at: now,
    updated_at: now,
  };
  const delivery = {
    id: randomUUID(),
    match_id: match.id,
    innings_id: innings.id,
    sequence: 1,
    over_number: 1,
    ball_in_over: 1,
    striker_id: playerA.id,
    non_striker_id: playerB.id,
    bowler_id: playerB.id,
    batter_runs: 4,
    boundary_runs: 4,
    total_runs: 4,
    is_legal: 1,
    counts_as_ball: 1,
    idempotency_key: `prod-${stamp}`,
    created_by: userId,
    metadata: { source: "production-check" },
    created_at: now,
    updated_at: now,
  };
  const event = {
    id: randomUUID(),
    match_id: match.id,
    innings_id: innings.id,
    type: "delivery",
    message: "Four runs",
    payload: { runs: 4 },
    actor_id: userId,
    created_at: now,
    updated_at: now,
  };
  const audit = {
    id: randomUUID(),
    match_id: match.id,
    actor_id: userId,
    action: "delivery.record",
    entity_type: "delivery",
    entity_id: delivery.id,
    before: {},
    after: { runs: 4 },
    created_at: now,
    updated_at: now,
  };
  const permission = {
    id: randomUUID(),
    match_id: match.id,
    user_id: userId,
    role: "owner",
    created_at: now,
    updated_at: now,
  };

  return {
    now,
    matchId: match.id,
    teamAId: teamA.id,
    teamAName: teamA.name,
    snapshot: {
      kind: "crease-snapshot",
      version: 1,
      serverTime: now,
      userId,
      tables: {
        cricket_teams: [teamA, teamB],
        cricket_players: [playerA, playerB],
        cricket_matches: [match],
        cricket_match_teams: [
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
        ],
        cricket_match_players: [
          {
            id: randomUUID(),
            match_id: match.id,
            team_id: teamA.id,
            player_id: playerA.id,
            name: playerA.full_name,
            role: playerA.role,
            batting_style: "right_hand",
            bowling_style: "none",
            batting_order: 1,
            is_playing_xi: 1,
            created_at: now,
            updated_at: now,
          },
          {
            id: randomUUID(),
            match_id: match.id,
            team_id: teamB.id,
            player_id: playerB.id,
            name: playerB.full_name,
            role: playerB.role,
            batting_style: "right_hand",
            bowling_style: "right_arm_fast",
            batting_order: 2,
            is_playing_xi: 1,
            created_at: now,
            updated_at: now,
          },
        ],
        cricket_innings: [innings],
        cricket_deliveries: [delivery],
        cricket_match_events: [event],
        cricket_audit_logs: [audit],
        cricket_match_permissions: [permission],
      },
    },
  };
}

async function main() {
  console.log(`Production sync check against ${base}`);

  const health = await api("/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.json.ok, true);
  check(`health is up (${String(health.json.database)})`);

  // Device 1: register and push a complete match.
  const deviceOne = await register("Prod Device One", `prod-sync-a-${stamp}@example.com`);
  const userId = String((deviceOne.user as Json).id);
  check("device one registers and receives a secure cookie session");

  const built = buildSnapshot(userId);
  const push = await api("/api/sync/push", {
    method: "POST",
    cookie: deviceOne.cookie,
    body: { snapshot: built.snapshot },
  });
  assert.equal(push.status, 200, JSON.stringify(push.json));
  const applied = push.json.applied as Record<string, number>;
  assert.equal(applied.cricket_matches, 1);
  assert.equal(applied.cricket_deliveries, 1);
  assert.equal(applied.cricket_innings, 1);
  check("device one pushes teams, match, innings and the delivery log");

  // Device 2: a brand new client, bearer token only (the native app path).
  const login = await api("/api/auth/login", {
    method: "POST",
    body: { email: `prod-sync-a-${stamp}@example.com`, password },
  });
  assert.equal(login.status, 200, JSON.stringify(login.json));
  const deviceTwoToken = login.json.token as string;
  assert.ok(deviceTwoToken, "login returns a bearer token");

  const pull = await api("/api/sync/pull", { token: deviceTwoToken });
  assert.equal(pull.status, 200);
  const snapshot = pull.json.snapshot as Json;
  assert.equal(snapshot.userId, userId);
  const tables = snapshot.tables as Record<string, Json[]>;
  assert.equal(tables.cricket_matches.length, 1);
  assert.equal(tables.cricket_matches[0].id, built.matchId);
  assert.equal(tables.cricket_deliveries.length, 1);
  assert.equal(tables.cricket_deliveries[0].total_runs, 4);
  assert.equal(tables.cricket_innings.length, 1);
  check("device two signs in and pulls the same private match");

  // Same pull over the cookie session proves both transports agree.
  const pullCookie = await api("/api/sync/pull", { cookie: login.cookie });
  assert.equal(pullCookie.status, 200);
  assert.equal((pullCookie.json.snapshot as Json).userId, userId);
  check("the cookie session sees the same account on device two");

  const listA = await api("/api/cloud/matches", { token: deviceTwoToken });
  assert.equal(listA.status, 200);
  assert.equal((listA.json.matches as Json[]).length, 1);
  const detailA = await api(`/api/cloud/matches/${built.matchId}`, {
    token: deviceTwoToken,
  });
  assert.equal(detailA.status, 200);
  assert.equal(((detailA.json.state as Json).match as Json).id, built.matchId);
  check("the dashboard list and match detail load from the cloud");

  // Account B: must see nothing and must not be able to claim device A's rows.
  const deviceB = await register("Prod Device B", `prod-sync-b-${stamp}@example.com`);
  const pullB = await api("/api/sync/pull", { token: deviceB.token });
  assert.equal(pullB.status, 200);
  const tablesB = (pullB.json.snapshot as Json).tables as Record<string, Json[]>;
  assert.equal(tablesB.cricket_matches.length, 0);
  const detailB = await api(`/api/cloud/matches/${built.matchId}`, {
    token: deviceB.token,
  });
  assert.equal(detailB.status, 404);
  check("a second account sees an empty history and cannot open the match");

  const hijack = await api("/api/sync/push", {
    method: "POST",
    token: deviceB.token,
    body: {
      snapshot: {
        kind: "crease-snapshot",
        version: 1,
        serverTime: built.now + 5_000,
        userId: userId,
        tables: {
          cricket_teams: [
            {
              id: built.teamAId,
              name: "Hijacked XI",
              short_name: "HIJ",
              primary_color: "#FF0000",
              secondary_color: "#000000",
              created_by: String((deviceB.user as Json).id),
              created_at: built.now,
              updated_at: built.now + 5_000,
            },
          ],
          cricket_players: [],
          cricket_matches: [],
          cricket_match_teams: [],
          cricket_match_players: [],
          cricket_innings: [
            {
              id: randomUUID(),
              match_id: built.matchId,
              innings_number: 2,
              batting_team_id: built.teamAId,
              bowling_team_id: built.teamAId,
              status: "in_progress",
              created_at: built.now,
              updated_at: built.now,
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
  assert.equal(hijack.status, 200, JSON.stringify(hijack.json));
  const appliedHijack = hijack.json.applied as Record<string, number>;
  assert.ok(
    (appliedHijack.cricket_innings ?? 0) === 0,
    "a foreign innings must be rejected",
  );

  const verify = await api("/api/sync/pull", { token: deviceTwoToken });
  const verifyTables = (verify.json.snapshot as Json).tables as Record<string, Json[]>;
  const teamA = verifyTables.cricket_teams.find((row) => row.id === built.teamAId);
  assert.equal(teamA?.name, built.teamAName, "the team name must not be overwritten");
  assert.equal(verifyTables.cricket_innings.length, 1, "no foreign innings accepted");
  check("another account cannot hijack rows by reusing their ids");

  console.log(`\nProduction sync check passed for ${base}.`);
}

main()
  .catch((error) => {
    console.error("Production sync check failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup();
  });
