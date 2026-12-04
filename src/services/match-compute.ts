import {
  computeInnings,
  withRuleDefaults,
  type EngineDelivery,
  type InningsComputation,
  type InningsCompletionReason,
} from "@/cricket-engine";
import type {
  DeliveryRow,
  InningsRow,
  MatchPlayerRow,
  MatchRow,
} from "@/lib/db/types";

export interface ComputedInnings {
  row: InningsRow;
  computation: InningsComputation;
  battingPlayerIds: string[];
  bowlingPlayerIds: string[];
}

export function toEngineDelivery(row: DeliveryRow): EngineDelivery {
  return {
    id: row.id,
    sequence: row.sequence,
    strikerId: row.strikerId,
    nonStrikerId: row.nonStrikerId,
    bowlerId: row.bowlerId,
    batterRuns: row.batterRuns,
    boundaryRuns: row.boundaryRuns,
    wideRuns: row.wideRuns,
    noBallRuns: row.noBallRuns,
    byeRuns: row.byeRuns,
    legByeRuns: row.legByeRuns,
    penaltyRuns: row.penaltyRuns,
    isFreeHit: row.isFreeHit,
    countsAsBall: row.countsAsBall,
    isVoided: row.isVoided,
    wicket: row.wicketType
      ? {
          type: row.wicketType,
          dismissedPlayerId: row.dismissedPlayerId ?? "",
          fielderId: row.fielderId,
          incomingBatterId: row.incomingBatterId,
          notes: row.wicketNotes,
        }
      : null,
  };
}

export function playingXi(
  players: MatchPlayerRow[],
  teamId: string,
): string[] {
  return players
    .filter(
      (p) =>
        p.teamId === teamId &&
        p.isPlayingXI &&
        !p.isSubstitute &&
        p.isActive,
    )
    .sort((a, b) => a.battingOrder - b.battingOrder || a.name.localeCompare(b.name))
    .map((p) => p.playerId);
}

export function computeAllInnings(
  match: MatchRow,
  players: MatchPlayerRow[],
  inningsRows: InningsRow[],
  deliveries: DeliveryRow[],
): ComputedInnings[] {
  return [...inningsRows]
    .sort((a, b) => a.inningsNumber - b.inningsNumber)
    .map((row) => {
      const battingPlayerIds = playingXi(players, row.battingTeamId);
      const bowlingPlayerIds = playingXi(players, row.bowlingTeamId);
      const inningsDeliveries = deliveries
        .filter((d) => d.inningsId === row.id)
        .map(toEngineDelivery);
      const forceComplete: InningsCompletionReason | null =
        row.status === "completed" &&
        (row.completionReason === "match_ended" ||
          row.completionReason === "manual" ||
          row.completionReason === "forfeiture")
          ? row.completionReason
          : null;
      const rules = withRuleDefaults(match.rules);
      const sideCap =
        rules.maxWicketsMode === "manual"
          ? row.battingTeamId === match.homeTeamId
            ? rules.homeMaxWickets
            : rules.awayMaxWickets
          : null;
      const computation = computeInnings({
        rules,
        maxWickets: sideCap ?? undefined,
        battingPlayerIds,
        bowlingPlayerIds,
        deliveries: inningsDeliveries,
        target: row.targetRuns,
        isDeclared: row.isDeclared,
        isForfeited: row.isForfeited,
        forceCompleteReason: forceComplete,
        strikerId: row.currentStrikerId,
        nonStrikerId: row.currentNonStrikerId,
        bowlerId: row.currentBowlerId,
      });
      return { row, computation, battingPlayerIds, bowlingPlayerIds };
    });
}
