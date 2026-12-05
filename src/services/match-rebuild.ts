import { asc, eq, inArray } from "drizzle-orm";
import {
  evaluateMatchResult,
  type MatchInningsSummary,
  type MatchResult,
} from "@/cricket-engine";
import {
  deliveries,
  innings,
  matchEvents,
  matchPlayers,
  matches,
  matchTeams,
} from "@/lib/db/schema";
import type { Executor, MatchRow } from "@/lib/db/types";
import { computeAllInnings } from "./match-compute";

export interface RebuildResult {
  match: MatchRow;
  result: MatchResult;
  activeInningsNumber: number | null;
}

/**
 * Rebuild every derived match value from the delivery log. This is the only
 * place match aggregates are written, so a corrected or voided ball can never
 * leave stale totals behind.
 */
export async function rebuildMatch(
  executor: Executor,
  matchId: string,
  options: { actorId?: string | null; recordEvents?: boolean } = {},
): Promise<RebuildResult> {
  const matchRows = await executor
    .select()
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);
  const match = matchRows[0];
  if (!match) throw new Error("Match not found");

  const [teams, players, inningsRows, deliveryRows] = await Promise.all([
    executor.select().from(matchTeams).where(eq(matchTeams.matchId, matchId)),
    executor.select().from(matchPlayers).where(eq(matchPlayers.matchId, matchId)),
    executor
      .select()
      .from(innings)
      .where(eq(innings.matchId, matchId))
      .orderBy(asc(innings.inningsNumber)),
    executor
      .select()
      .from(deliveries)
      .where(eq(deliveries.matchId, matchId))
      .orderBy(asc(deliveries.inningsId), asc(deliveries.sequence)),
  ]);

  if (teams.length < 2) throw new Error("Match teams are incomplete");

  const computed = computeAllInnings(match, players, inningsRows, deliveryRows);
  let activeInningsNumber: number | null = null;

  for (const item of computed) {
    const { row, computation } = item;
    if (!row.startedAt) continue;

    const isComplete = computation.isComplete;
    const completedNow = isComplete && row.status !== "completed";
    const reopened = !isComplete && row.status === "completed";

    const hasDeliveries = computation.scoredDeliveries.length > 0;
    const lastActiveDelivery = computation.scoredDeliveries.at(-1)?.delivery;
    const nextStriker = isComplete ? row.currentStrikerId : computation.strikerId;
    const nextNonStriker = isComplete
      ? row.currentNonStrikerId
      : computation.nonStrikerId;
    /*
     * Between overs the innings row keeps the bowler who just finished so the
     * over-complete screen can show their figures. A newly selected next-over
     * bowler is written by changePlayers and is preserved here. Mid-over the
     * bowler of the current over (the last active delivery) is authoritative;
     * this also normalises an undo that reopens an over.
     */
    const nextBowler = isComplete
      ? (computation.bowlerId ?? row.currentBowlerId)
      : !hasDeliveries
        ? row.currentBowlerId
        : computation.overComplete
          ? (computation.bowlerId ??
            computation.lastOverBowlerId ??
            row.currentBowlerId)
          : (lastActiveDelivery?.bowlerId ??
            computation.bowlerId ??
            row.currentBowlerId);

    await executor
      .update(innings)
      .set({
        status: isComplete ? "completed" : "in_progress",
        completionReason: isComplete ? computation.completionReason : null,
        totalRuns: computation.runs,
        wickets: computation.wickets,
        legalBalls: computation.legalBalls,
        currentStrikerId: nextStriker,
        currentNonStrikerId: nextNonStriker,
        currentBowlerId: nextBowler,
        completedAt: isComplete ? (row.completedAt ?? new Date()) : null,
        updatedAt: new Date(),
      })
      .where(eq(innings.id, row.id));

    if (!isComplete) {
      activeInningsNumber = row.inningsNumber;
    }

    if (options.recordEvents !== false) {
      if (completedNow) {
        await executor.insert(matchEvents).values({
          matchId,
          inningsId: row.id,
          type: "innings_ended",
          message: `Innings ${row.inningsNumber} ended (${computation.completionReason?.replaceAll("_", " ") ?? "complete"}) at ${computation.runs}/${computation.wickets} (${computation.oversText} ov)`,
          payload: {
            inningsNumber: row.inningsNumber,
            runs: computation.runs,
            wickets: computation.wickets,
            legalBalls: computation.legalBalls,
            reason: computation.completionReason,
          },
          actorId: options.actorId ?? null,
        });
      }
      if (reopened) {
        await executor.insert(matchEvents).values({
          matchId,
          inningsId: row.id,
          type: "correction",
          message: `Innings ${row.inningsNumber} reopened after a correction`,
          actorId: options.actorId ?? null,
        });
      }
    }
  }

  const summaries: MatchInningsSummary[] = computed.map(({ row, computation }) => ({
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

  const result = evaluateMatchResult({
    rules: match.rules,
    innings: summaries,
    teams: teams.map((t) => ({
      id: t.teamId,
      name: t.name,
      shortName: t.shortName,
    })),
    homeTeamId: match.homeTeamId,
    manualResult: manual,
  });

  const starteInnings = computed.filter((c) => c.row.startedAt);
  const activeRow = computed.find(
    (c) => c.row.startedAt && !c.computation.isComplete,
  )?.row;

  let status = match.status;
  let completedAt = match.completedAt;
  let resultType = match.resultType;
  let resultText = match.resultText;
  let winnerTeamId = match.winnerTeamId;

  if (!manual) {
    if (result.type === "win" || result.type === "tie") {
      resultType = result.type;
      resultText = result.text;
      winnerTeamId = result.winnerTeamId;
      completedAt = match.completedAt ?? new Date();
      if (!["archived", "paused"].includes(match.status)) status = "completed";
    } else if (
      match.resultType !== "none" &&
      match.resultRecordedBy === null &&
      match.status === "completed"
    ) {
      // A correction has removed the decisive passage of play.
      resultType = "none";
      resultText = null;
      winnerTeamId = null;
      completedAt = null;
      status = activeRow ? "live" : "innings_break";
    }
  }

  if (
    !["archived", "paused", "completed", "abandoned"].includes(status)
  ) {
    if (activeRow) status = "live";
    else if (starteInnings.length > 0) status = "innings_break";
    else status = match.status === "draft" ? "draft" : "scheduled";
  }

  const currentInningsNumber =
    activeRow?.inningsNumber ??
    (starteInnings.length > 0
      ? Math.max(...starteInnings.map((c) => c.row.inningsNumber))
      : 0);
  const lastStarted = starteInnings
    .slice()
    .sort((a, b) => b.row.inningsNumber - a.row.inningsNumber)[0];

  const [updated] = await executor
    .update(matches)
    .set({
      status,
      resultType,
      resultText,
      winnerTeamId,
      completedAt,
      currentInningsNumber,
      targetRuns: activeRow?.targetRuns ?? lastStarted?.row.targetRuns ?? null,
      revision: match.revision + 1,
      updatedAt: new Date(),
    })
    .where(eq(matches.id, matchId))
    .returning();

  return {
    match: updated ?? match,
    result,
    activeInningsNumber:
      activeInningsNumber ?? activeRow?.inningsNumber ?? null,
  };
}

/** Fetch the match row inside a transaction and reject missing matches. */
export async function getMatchForWrite(
  executor: Executor,
  matchId: string,
): Promise<MatchRow> {
  const rows = await executor
    .select()
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);
  const match = rows[0];
  if (!match) throw new Error("Match not found");
  return match;
}

/** Active deliveries for an innings, ordered. */
export async function activeInningsDeliveries(
  executor: Executor,
  inningsId: string,
) {
  return executor
    .select()
    .from(deliveries)
    .where(eq(deliveries.inningsId, inningsId))
    .orderBy(asc(deliveries.sequence));
}

export async function deleteEmptyInnings(
  executor: Executor,
  inningsIds: string[],
): Promise<void> {
  if (inningsIds.length === 0) return;
  await executor.delete(innings).where(inArray(innings.id, inningsIds));
}
