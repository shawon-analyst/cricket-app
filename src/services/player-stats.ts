import { and, asc, eq, inArray, or } from "drizzle-orm";
import { ApiError } from "@/lib/api";
import { db } from "@/lib/db";
import { deliveries, matches, matchPlayers, players, teams } from "@/lib/db/schema";
import { BOWLER_CREDITED } from "@/cricket-engine";
import type { SessionUser } from "@/lib/auth/session";

export interface InningsBatting {
  inningsId: string;
  matchId: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  dismissed: boolean;
}

export interface InningsBowling {
  inningsId: string;
  matchId: string;
  legalBalls: number;
  runs: number;
  wickets: number;
  maidens: number;
}

export interface CareerStats {
  playerId: string;
  matches: number;
  batting: {
    innings: number;
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    dismissals: number;
    notOuts: number;
    highestScore: number;
    fifties: number;
    hundreds: number;
    average: number | null;
    strikeRate: number;
  };
  bowling: {
    innings: number;
    legalBalls: number;
    oversText: string;
    runs: number;
    wickets: number;
    maidens: number;
    average: number | null;
    economy: number | null;
    strikeRate: number | null;
    bestWickets: number;
    bestRuns: number;
    fiveWicketInnings: number;
  };
}

/**
 * Only the delivery fields career statistics actually read are fetched.
 * Loading the full delivery row (metadata, audit fields, notes) made the
 * query needlessly wide and was the trigger for the missing-column failure.
 */
export type DeliveryStatRow = Pick<
  typeof deliveries.$inferSelect,
  | "matchId"
  | "inningsId"
  | "sequence"
  | "strikerId"
  | "nonStrikerId"
  | "bowlerId"
  | "batterRuns"
  | "boundaryRuns"
  | "wideRuns"
  | "noBallRuns"
  | "isLegal"
  | "isVoided"
  | "wicketType"
  | "dismissedPlayerId"
  | "fielderId"
>;

function overs(balls: number, bpo = 6): string {
  return `${Math.floor(balls / bpo)}.${balls % bpo}`;
}

export function computeCareerStats(rows: DeliveryStatRow[]): Map<string, CareerStats> {
  const battingInnings = new Map<string, Map<string, InningsBatting>>();
  const bowlingInnings = new Map<string, Map<string, InningsBowling>>();
  const matchIdsByPlayer = new Map<string, Set<string>>();

  const battingEntry = (playerId: string, inningsId: string, matchId: string) => {
    let map = battingInnings.get(playerId);
    if (!map) {
      map = new Map();
      battingInnings.set(playerId, map);
    }
    let entry = map.get(inningsId);
    if (!entry) {
      entry = {
        inningsId,
        matchId,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        dismissed: false,
      };
      map.set(inningsId, entry);
    }
    return entry;
  };

  const bowlingEntry = (playerId: string, inningsId: string, matchId: string) => {
    let map = bowlingInnings.get(playerId);
    if (!map) {
      map = new Map();
      bowlingInnings.set(playerId, map);
    }
    let entry = map.get(inningsId);
    if (!entry) {
      entry = {
        inningsId,
        matchId,
        legalBalls: 0,
        runs: 0,
        wickets: 0,
        maidens: 0,
      };
      map.set(inningsId, entry);
    }
    return entry;
  };

  const active = [...rows]
    .filter((r) => !r.isVoided)
    .sort((a, b) => a.inningsId.localeCompare(b.inningsId) || a.sequence - b.sequence);

  for (const row of active) {
    const striker = battingEntry(row.strikerId, row.inningsId, row.matchId);
    battingEntry(row.nonStrikerId, row.inningsId, row.matchId);
    striker.runs += row.batterRuns;
    if (row.wideRuns === 0) striker.balls += 1;
    if (row.boundaryRuns === 4) striker.fours += 1;
    if (row.boundaryRuns === 6) striker.sixes += 1;

    if (row.dismissedPlayerId && row.wicketType !== "retired_hurt") {
      const entry = battingEntry(row.dismissedPlayerId, row.inningsId, row.matchId);
      entry.dismissed = true;
    }

    const bowling = bowlingEntry(row.bowlerId, row.inningsId, row.matchId);
    if (row.isLegal) bowling.legalBalls += 1;
    bowling.runs += row.batterRuns + row.wideRuns + row.noBallRuns;
    if (row.wicketType && BOWLER_CREDITED.has(row.wicketType)) {
      bowling.wickets += 1;
    }

    for (const playerId of [
      row.strikerId,
      row.nonStrikerId,
      row.bowlerId,
      row.dismissedPlayerId,
      row.fielderId,
    ]) {
      if (!playerId) continue;
      let set = matchIdsByPlayer.get(playerId);
      if (!set) {
        set = new Set();
        matchIdsByPlayer.set(playerId, set);
      }
      set.add(row.matchId);
    }
  }

  // Maidens, computed from consecutive legal-ball windows per bowler.
  for (const [playerId, inningsMap] of bowlingInnings) {
    for (const [inningsId, entry] of inningsMap) {
      const rowsForBowler = active.filter(
        (r) => r.inningsId === inningsId && r.bowlerId === playerId,
      );
      let legal = 0;
      let conceded = 0;
      let bowlersInOver = new Set<string>();
      let maidens = 0;
      for (const row of rowsForBowler) {
        if (legal > 0 && legal % 6 === 0) {
          if (conceded === 0 && bowlersInOver.size === 1) maidens += 1;
          conceded = 0;
          bowlersInOver = new Set();
        }
        bowlersInOver.add(row.bowlerId);
        conceded += row.batterRuns + row.wideRuns + row.noBallRuns;
        if (row.isLegal) legal += 1;
      }
      if (legal > 0 && legal % 6 === 0 && conceded === 0 && bowlersInOver.size === 1) {
        maidens += 1;
      }
      entry.maidens = maidens;
    }
  }

  const stats = new Map<string, CareerStats>();
  for (const [playerId, inningsMap] of battingInnings) {
    const list = [...inningsMap.values()];
    const runs = list.reduce((s, i) => s + i.runs, 0);
    const balls = list.reduce((s, i) => s + i.balls, 0);
    const dismissals = list.filter((i) => i.dismissed).length;
    const scores = list.map((i) => i.runs);
    const bowlingMap = bowlingInnings.get(playerId) ?? new Map();
    const bowlingList = [...bowlingMap.values()];
    const wickets = bowlingList.reduce((s, i) => s + i.wickets, 0);
    const bowlingRuns = bowlingList.reduce((s, i) => s + i.runs, 0);
    const bowlingBalls = bowlingList.reduce((s, i) => s + i.legalBalls, 0);
    const maidens = bowlingList.reduce((s, i) => s + i.maidens, 0);
    const best = bowlingList
      .slice()
      .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
    stats.set(playerId, {
      playerId,
      matches: matchIdsByPlayer.get(playerId)?.size ?? 0,
      batting: {
        innings: list.length,
        runs,
        balls,
        fours: list.reduce((s, i) => s + i.fours, 0),
        sixes: list.reduce((s, i) => s + i.sixes, 0),
        dismissals,
        notOuts: list.length - dismissals,
        highestScore: scores.length ? Math.max(...scores) : 0,
        fifties: scores.filter((s) => s >= 50 && s < 100).length,
        hundreds: scores.filter((s) => s >= 100).length,
        average: dismissals > 0 ? Math.round((runs / dismissals) * 100) / 100 : null,
        strikeRate: balls > 0 ? Math.round((runs / balls) * 10000) / 100 : 0,
      },
      bowling: {
        innings: bowlingList.length,
        legalBalls: bowlingBalls,
        oversText: overs(bowlingBalls),
        runs: bowlingRuns,
        wickets,
        maidens,
        average: wickets > 0 ? Math.round((bowlingRuns / wickets) * 100) / 100 : null,
        economy: bowlingBalls > 0 ? Math.round((bowlingRuns / (bowlingBalls / 6)) * 100) / 100 : null,
        strikeRate: wickets > 0 ? Math.round((bowlingBalls / wickets) * 100) / 100 : null,
        bestWickets: best?.wickets ?? 0,
        bestRuns: best?.runs ?? 0,
        fiveWicketInnings: bowlingList.filter((i) => i.wickets >= 5).length,
      },
    });
  }

  // Bowlers who never batted still deserve a career entry.
  for (const playerId of bowlingInnings.keys()) {
    if (stats.has(playerId)) continue;
    const bowlingMap = bowlingInnings.get(playerId)!;
    const bowlingList = [...bowlingMap.values()];
    const wickets = bowlingList.reduce((s, i) => s + i.wickets, 0);
    const bowlingRuns = bowlingList.reduce((s, i) => s + i.runs, 0);
    const bowlingBalls = bowlingList.reduce((s, i) => s + i.legalBalls, 0);
    const best = bowlingList.slice().sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
    stats.set(playerId, {
      playerId,
      matches: matchIdsByPlayer.get(playerId)?.size ?? 0,
      batting: {
        innings: 0,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        dismissals: 0,
        notOuts: 0,
        highestScore: 0,
        fifties: 0,
        hundreds: 0,
        average: null,
        strikeRate: 0,
      },
      bowling: {
        innings: bowlingList.length,
        legalBalls: bowlingBalls,
        oversText: overs(bowlingBalls),
        runs: bowlingRuns,
        wickets,
        maidens: bowlingList.reduce((s, i) => s + i.maidens, 0),
        average: wickets > 0 ? Math.round((bowlingRuns / wickets) * 100) / 100 : null,
        economy: bowlingBalls > 0 ? Math.round((bowlingRuns / (bowlingBalls / 6)) * 100) / 100 : null,
        strikeRate: wickets > 0 ? Math.round((bowlingBalls / wickets) * 100) / 100 : null,
        bestWickets: best?.wickets ?? 0,
        bestRuns: best?.runs ?? 0,
        fiveWicketInnings: bowlingList.filter((i) => i.wickets >= 5).length,
      },
    });
  }

  return stats;
}

/**
 * Career statistics are always derived from deliveries belonging to matches
 * owned by the signed-in account. A user with no deliveries gets an empty map,
 * which is a valid result rather than a hidden error.
 */
export async function getCareerStatsForPlayers(
  userId: string,
  playerIds?: string[],
): Promise<Map<string, CareerStats>> {
  if (playerIds && playerIds.length === 0) return new Map();
  const conditions = [eq(matches.createdBy, userId)];
  if (playerIds && playerIds.length > 0) {
    conditions.push(
      or(
        ...playerIds.flatMap((id) => [
          eq(deliveries.strikerId, id),
          eq(deliveries.nonStrikerId, id),
          eq(deliveries.bowlerId, id),
          eq(deliveries.dismissedPlayerId, id),
        ]),
      )!,
    );
  }

  const rows = await db
    .select({
      matchId: deliveries.matchId,
      inningsId: deliveries.inningsId,
      sequence: deliveries.sequence,
      strikerId: deliveries.strikerId,
      nonStrikerId: deliveries.nonStrikerId,
      bowlerId: deliveries.bowlerId,
      batterRuns: deliveries.batterRuns,
      boundaryRuns: deliveries.boundaryRuns,
      wideRuns: deliveries.wideRuns,
      noBallRuns: deliveries.noBallRuns,
      isLegal: deliveries.isLegal,
      isVoided: deliveries.isVoided,
      wicketType: deliveries.wicketType,
      dismissedPlayerId: deliveries.dismissedPlayerId,
      fielderId: deliveries.fielderId,
    })
    .from(deliveries)
    .innerJoin(matches, eq(deliveries.matchId, matches.id))
    .where(and(...conditions));

  return computeCareerStats(rows);
}

export async function listPlayersWithTeams(userId: string) {
  return db
    .select({
      player: players,
      team: teams,
    })
    .from(players)
    .leftJoin(teams, eq(players.teamId, teams.id))
    .where(eq(players.createdBy, userId))
    .orderBy(asc(players.fullName));
}

export async function listTeamsWithPlayers(userId: string) {
  const teamRows = await db
    .select()
    .from(teams)
    .where(eq(teams.createdBy, userId))
    .orderBy(asc(teams.name));
  if (teamRows.length === 0) return [];
  const playerRows = await db
    .select()
    .from(players)
    .where(
      and(
        eq(players.createdBy, userId),
        eq(players.isActive, true),
        inArray(
          players.teamId,
          teamRows.map((team) => team.id),
        ),
      ),
    )
    .orderBy(asc(players.battingOrder), asc(players.fullName));
  return teamRows.map((team) => ({
    ...team,
    players: playerRows.filter((p) => p.teamId === team.id),
  }));
}

export async function getPlayerWithStats(playerId: string, user: SessionUser) {
  const rows = await db
    .select({ player: players, team: teams })
    .from(players)
    .leftJoin(teams, eq(players.teamId, teams.id))
    .where(and(eq(players.id, playerId), eq(players.createdBy, user.id)))
    .limit(1);
  if (!rows[0]) throw new ApiError(404, "Player not found.");
  const stats = (await getCareerStatsForPlayers(user.id, [playerId])).get(playerId) ?? null;
  return { ...rows[0], stats };
}

export async function countTeamMatches(teamId: string): Promise<number> {
  const rows = await db
    .select({ id: matchPlayers.id })
    .from(matchPlayers)
    .where(eq(matchPlayers.teamId, teamId))
    .limit(1);
  return rows.length;
}

/** Ownership is absolute: no account can manage another account's team. */
export function canManageTeam(
  user: SessionUser,
  team: { createdBy: string | null },
): boolean {
  return team.createdBy === user.id;
}
