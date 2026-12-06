import { desc, eq, or } from "drizzle-orm";
import {
  evaluateMatchResult,
  followOnEligibility,
  nextInningsSetup,
  type FollowOnEligibility,
  type InningsComputation,
  type MatchResult,
  type NextInningsSetup,
} from "../cricket-engine";
import { db as localDb } from "../lib/db";
import {
  deliveries,
  innings,
  matchEvents,
  matchPlayers,
  matches,
  matchTeams,
} from "../lib/db/schema";
import type {
  Database,
  DeliveryRow,
  InningsRow,
  MatchEventRow,
  MatchPlayerRow,
  MatchRow,
  MatchTeamRow,
} from "../lib/db/types";
import { computeAllInnings, inningsWithEndsOverride } from "./match-compute";

export type InningsStateDTO = InningsRow & {
  computation: InningsComputation;
  isCurrent: boolean;
  battingPlayerIds: string[];
  bowlingPlayerIds: string[];
};

export interface MatchState {
  match: MatchRow;
  teams: MatchTeamRow[];
  players: MatchPlayerRow[];
  innings: InningsStateDTO[];
  currentInnings: InningsStateDTO | null;
  result: MatchResult;
  followOn: FollowOnEligibility;
  nextInnings: NextInningsSetup;
  events: MatchEventRow[];
  /** Delivery rows for the current innings, newest last (active only). */
  currentDeliveries: DeliveryRow[];
  /** Active deliveries for the latest started innings, including a completed one. */
  latestDeliveries: DeliveryRow[];
}

export async function loadMatchState(
  matchKey: string,
  options: { includeEvents?: boolean; shareCodeOnly?: boolean } = {},
  database: Database = localDb,
): Promise<MatchState | null> {
  const db = database;
  const matchRows = await db
    .select()
    .from(matches)
    .where(
      options.shareCodeOnly
        ? eq(matches.shareCode, matchKey)
        : or(eq(matches.id, matchKey), eq(matches.shareCode, matchKey)),
    )
    .limit(1);
  const match = matchRows[0];
  if (!match) return null;

  const [teamRows, playerRows, inningsRows, eventRows] = await Promise.all([
    db
      .select()
      .from(matchTeams)
      .where(eq(matchTeams.matchId, match.id))
      .orderBy(matchTeams.side),
    db
      .select()
      .from(matchPlayers)
      .where(eq(matchPlayers.matchId, match.id))
      .orderBy(matchPlayers.battingOrder, matchPlayers.name),
    db
      .select()
      .from(innings)
      .where(eq(innings.matchId, match.id))
      .orderBy(innings.inningsNumber),
    // Player-change events are always loaded so an explicit end swap can be
    // distinguished from a stale innings row; they are only exposed when
    // requested.
    db
      .select()
      .from(matchEvents)
      .where(eq(matchEvents.matchId, match.id))
      .orderBy(desc(matchEvents.createdAt))
      .limit(60),
  ]);

  const activeRow =
    [...inningsRows]
      .sort((a, b) => b.inningsNumber - a.inningsNumber)
      .find((i) => i.startedAt && i.status !== "completed") ?? null;

  const deliveryRows = await db
    .select()
    .from(deliveries)
    .where(eq(deliveries.matchId, match.id))
    .orderBy(deliveries.inningsId, deliveries.sequence);

  const computed = computeAllInnings(match, playerRows, inningsRows, deliveryRows, {
    honorPersistedEnds: true,
    authoritativeEndsInningsIds: inningsWithEndsOverride(
      eventRows,
      deliveryRows,
    ),
  });
  const current = computed.find((c) => c.row.id === activeRow?.id) ?? null;

  const summaries = computed.map(({ row, computation }) => ({
    inningsNumber: row.inningsNumber,
    battingTeamId: row.battingTeamId,
    bowlingTeamId: row.bowlingTeamId,
    runs: computation.runs,
    wickets: computation.wickets,
    legalBalls: computation.legalBalls,
    isComplete: computation.isComplete,
    completionReason: computation.completionReason,
    target: row.targetRuns,
    isDeclared: row.isDeclared,
    isForfeited: row.isForfeited,
    battersAvailable: computation.battersAvailable,
  }));

  const manual =
    match.resultRecordedBy && match.resultType !== "none"
      ? {
          type:
            match.resultType === "win"
              ? ("win" as const)
              : match.resultType === "draw"
                ? ("draw" as const)
                : match.resultType === "abandoned"
                  ? ("abandoned" as const)
                  : ("tie" as const),
          winnerTeamId: match.winnerTeamId,
          text: match.resultText,
        }
      : null;

  const teamInfos = teamRows.map((t) => ({
    id: t.teamId,
    name: t.name,
    shortName: t.shortName,
  }));
  const result = evaluateMatchResult({
    rules: match.rules,
    innings: summaries,
    teams: teamInfos,
    homeTeamId: match.homeTeamId,
    manualResult: manual,
  });
  const followOn = followOnEligibility(summaries, match.rules);
  const nextInnings = nextInningsSetup(
    {
      homeTeamId: match.homeTeamId,
      awayTeamId: match.awayTeamId,
      followOnEnforced: match.followOnEnforced,
    },
    summaries,
    match.rules,
  );

  const inningsDTOs: InningsStateDTO[] = computed.map(({ row, computation, battingPlayerIds, bowlingPlayerIds }) => ({
    ...row,
    computation,
    isCurrent: current?.row.id === row.id,
    battingPlayerIds,
    bowlingPlayerIds,
  }));

  const currentDeliveries = activeRow
    ? deliveryRows
        .filter((d) => d.inningsId === activeRow.id && !d.isVoided)
        .sort((a, b) => a.sequence - b.sequence)
    : [];

  const latestStartedRow =
    [...inningsRows]
      .filter((row) => row.startedAt)
      .sort((a, b) => b.inningsNumber - a.inningsNumber)[0] ?? null;
  const latestDeliveries = latestStartedRow
    ? deliveryRows
        .filter((d) => d.inningsId === latestStartedRow.id && !d.isVoided)
        .sort((a, b) => a.sequence - b.sequence)
    : [];

  return {
    match,
    teams: teamRows,
    players: playerRows,
    innings: inningsDTOs,
    currentInnings: inningsDTOs.find((i) => i.id === activeRow?.id) ?? null,
    result,
    followOn,
    nextInnings,
    events: options.includeEvents === false ? [] : eventRows,
    currentDeliveries,
    latestDeliveries,
  };
}
