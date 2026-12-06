import {
  computeInnings,
  withRuleDefaults,
  type EngineDelivery,
  type InningsComputation,
  type InningsCompletionReason,
} from "../cricket-engine";
import type {
  DeliveryRow,
  InningsRow,
  MatchEventRow,
  MatchPlayerRow,
  MatchRow,
} from "../lib/db/types";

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

/**
 * Innings whose persisted ends were explicitly overridden by the scorer after
 * the latest delivery. The innings row is written by `changePlayers`, so the
 * override is trusted only while it is newer than the last ball. This keeps a
 * stale row (written before the rotation fix) from overriding the delivery
 * log while still honouring a deliberate "swap ends" action.
 */
export function inningsWithEndsOverride(
  events: Pick<MatchEventRow, "inningsId" | "type" | "payload" | "createdAt">[],
  deliveries: Pick<DeliveryRow, "inningsId" | "createdAt" | "isVoided">[],
): Set<string> {
  const lastDeliveryAt = new Map<string, number>();
  for (const delivery of deliveries) {
    if (delivery.isVoided) continue;
    const at = delivery.createdAt.getTime();
    if (at > (lastDeliveryAt.get(delivery.inningsId) ?? 0)) {
      lastDeliveryAt.set(delivery.inningsId, at);
    }
  }

  const overridden = new Set<string>();
  for (const event of events) {
    if (event.type !== "player_change" || !event.inningsId) continue;
    if (event.payload?.changedEnds !== true) continue;
    if (
      event.createdAt.getTime() >
      (lastDeliveryAt.get(event.inningsId) ?? 0)
    ) {
      overridden.add(event.inningsId);
    }
  }
  return overridden;
}

export function computeAllInnings(
  match: MatchRow,
  players: MatchPlayerRow[],
  inningsRows: InningsRow[],
  deliveries: DeliveryRow[],
  options: {
    honorPersistedEnds?: boolean;
    authoritativeEndsInningsIds?: Set<string>;
  } = {},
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
        honorPersistedEnds: options.honorPersistedEnds ?? false,
        persistedEndsAuthoritative:
          options.authoritativeEndsInningsIds?.has(row.id) ?? false,
      });
      const phase =
        match.status === "completed" || match.status === "abandoned"
          ? "MATCH_COMPLETE"
          : computation.phase;
      return {
        row,
        computation: { ...computation, phase },
        battingPlayerIds,
        bowlingPlayerIds,
      };
    });
}
