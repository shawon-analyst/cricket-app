import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db as localDb } from "../lib/db";
import {
  deliveries,
  innings,
  matchPlayers,
  matches,
  matchTeams,
  players,
  teams,
} from "../lib/db/schema";
import type { SessionUser } from "../lib/auth/session";
import type { Database, MatchRow, MatchTeamRow } from "../lib/db/types";

export interface MatchListRow {
  match: MatchRow;
  home: MatchTeamRow | null;
  away: MatchTeamRow | null;
  currentInnings: typeof innings.$inferSelect | null;
  innings: (typeof innings.$inferSelect)[];
  inningsCount: number;
}

/**
 * Matches are private to the account that created them. There is no
 * administrator-wide view and no shared-permission bypass.
 */
export async function listMatchesForUser(
  user: SessionUser,
  options: { includeArchived?: boolean; publicOnly?: boolean } = {},
  database: Database = localDb,
): Promise<MatchListRow[]> {
  const db = database;
  const filters = [eq(matches.createdBy, user.id)];
  if (!options.includeArchived) filters.push(ne(matches.status, "archived"));
  if (options.publicOnly) {
    filters.push(
      inArray(matches.status, [
        "live",
        "paused",
        "innings_break",
        "completed",
        "abandoned",
      ]),
    );
  }

  const matchRows = await db
    .select()
    .from(matches)
    .where(and(...filters))
    .orderBy(desc(matches.matchDate), desc(matches.createdAt));
  if (matchRows.length === 0) return [];

  const ids = matchRows.map((m) => m.id);
  const [teamRows, inningsRows] = await Promise.all([
    db.select().from(matchTeams).where(inArray(matchTeams.matchId, ids)),
    db
      .select()
      .from(innings)
      .where(inArray(innings.matchId, ids))
      .orderBy(asc(innings.inningsNumber)),
  ]);

  return matchRows.map((match) => {
    const matchInnings = inningsRows.filter((i) => i.matchId === match.id);
    return {
      match,
      home: teamRows.find((t) => t.matchId === match.id && t.side === "home") ?? null,
      away: teamRows.find((t) => t.matchId === match.id && t.side === "away") ?? null,
      currentInnings:
        matchInnings.find((i) => i.inningsNumber === match.currentInningsNumber) ??
        matchInnings.at(-1) ??
        null,
      innings: matchInnings,
      inningsCount: matchInnings.length,
    };
  });
}

export async function dashboardMetrics(
  user: SessionUser,
  database: Database = localDb,
) {
  const db = database;
  const rows = await listMatchesForUser(user, { includeArchived: true }, database);
  const [teamCount, playerCount, squadCount, aggregates] = await Promise.all([
    db
      .select({ id: teams.id })
      .from(teams)
      .where(eq(teams.createdBy, user.id)),
    db
      .select({ id: players.id })
      .from(players)
      .where(and(eq(players.createdBy, user.id), eq(players.isActive, true))),
    db
      .select({ id: matchPlayers.id })
      .from(matchPlayers)
      .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
      .where(eq(matches.createdBy, user.id)),
    db
      .select({
        runs: sql<number>`coalesce(sum(case when ${deliveries.isVoided} = 0 then ${deliveries.batterRuns} + ${deliveries.wideRuns} + ${deliveries.noBallRuns} + ${deliveries.byeRuns} + ${deliveries.legByeRuns} + ${deliveries.penaltyRuns} else 0 end), 0)`,
        wickets: sql<number>`coalesce(sum(case when ${deliveries.isVoided} = 0 and ${deliveries.wicketType} is not null then 1 else 0 end), 0)`,
      })
      .from(deliveries)
      .innerJoin(matches, eq(deliveries.matchId, matches.id))
      .where(eq(matches.createdBy, user.id)),
  ]);

  const totals = aggregates[0];
  return {
    matches: rows,
    teams: teamCount.length,
    players: playerCount.length,
    squadAppearances: squadCount.length,
    live: rows.filter((r) => ["live", "paused", "innings_break"].includes(r.match.status)).length,
    completed: rows.filter((r) => ["completed", "abandoned"].includes(r.match.status)).length,
    upcoming: rows.filter((r) => ["draft", "scheduled"].includes(r.match.status)).length,
    runs: Number(totals?.runs ?? 0),
    wickets: Number(totals?.wickets ?? 0),
  };
}
