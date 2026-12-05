import {
  deliveryTotal,
  economy,
  freeHitAfterDelivery,
  isLegalDelivery,
  oversText,
  runsRunForStrike,
  strikeRate,
} from "./delivery";
import { withRuleDefaults } from "./rules/types";
import { rotateStrike } from "./scoring/strike-rotation";
import type {
  BattingLine,
  BowlingLine,
  ExtrasBreakdown,
  FallOfWicket,
  InningsCompletionReason,
  InningsComputation,
  InningsInput,
  InningsPhase,
  OverSummary,
  Partnership,
  ScoredDelivery,
  WicketType,
} from "./types";
import { BOWLER_CREDITED } from "./types";

interface MutableOver {
  overNumber: number;
  bowlerIds: Set<string>;
  runs: number;
  conceded: number;
  wickets: number;
  legalBalls: number;
  deliveryCount: number;
}

export function emptyInnings(input?: Partial<InningsInput>): InningsComputation {
  return computeInnings({
    rules: input?.rules ?? withRuleDefaults({}),
    battingPlayerIds: input?.battingPlayerIds ?? [],
    bowlingPlayerIds: input?.bowlingPlayerIds ?? [],
    deliveries: [],
    target: input?.target ?? null,
  });
}

export function computeInnings(input: InningsInput): InningsComputation {
  const rules = withRuleDefaults(input.rules);
  const deliveries = [...input.deliveries]
    .filter((d) => (input.includeVoided ? true : !d.isVoided))
    .sort((a, b) => a.sequence - b.sequence);

  const batting = new Map<string, BattingLine>();
  const battingIds = [...new Set(input.battingPlayerIds)];
  battingIds.forEach((playerId, index) => {
    batting.set(playerId, {
      playerId,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      status: "yet_to_bat",
      dismissal: null,
      isNotOut: false,
      battingPosition: index + 1,
      strikeRate: 0,
    });
  });

  const bowling = new Map<string, BowlingLine>();
  [...new Set(input.bowlingPlayerIds)].forEach((playerId) => {
    bowling.set(playerId, {
      playerId,
      legalBalls: 0,
      runs: 0,
      wickets: 0,
      maidens: 0,
      wides: 0,
      noBalls: 0,
      dots: 0,
      economy: 0,
      oversText: "0.0",
    });
  });

  const extras: ExtrasBreakdown = {
    wides: 0,
    noBalls: 0,
    byes: 0,
    legByes: 0,
    penalties: 0,
    total: 0,
  };
  const fallOfWickets: FallOfWicket[] = [];
  const partnerships: Partnership[] = [];
  const overMap = new Map<number, MutableOver>();
  const scoredDeliveries: ScoredDelivery[] = [];

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let freeHit = false;
  let lastCompletedOverBowlerId: string | null = null;
  let lastDeliveryWasLegal = false;

  const firstDelivery = deliveries[0];
  let strikerId: string | null =
    firstDelivery?.strikerId ?? input.strikerId ?? null;
  let nonStrikerId: string | null =
    firstDelivery?.nonStrikerId ?? input.nonStrikerId ?? null;

  let partnershipBatters: [string, string] | null =
    strikerId && nonStrikerId && strikerId !== nonStrikerId
      ? [strikerId, nonStrikerId]
      : null;
  let partnershipRuns = 0;
  let partnershipBalls = 0;
  let partnershipNumber = 1;
  const retiredHurt = new Set<string>();

  const touchBatter = (playerId: string): BattingLine => {
    let line = batting.get(playerId);
    if (!line) {
      line = {
        playerId,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        status: "yet_to_bat",
        dismissal: null,
        isNotOut: false,
        battingPosition: batting.size + 1,
        strikeRate: 0,
      };
      batting.set(playerId, line);
    }
    if (line.status === "yet_to_bat") line.status = "not_out";
    return line;
  };

  const touchBowler = (playerId: string): BowlingLine => {
    let line = bowling.get(playerId);
    if (!line) {
      line = {
        playerId,
        legalBalls: 0,
        runs: 0,
        wickets: 0,
        maidens: 0,
        wides: 0,
        noBalls: 0,
        dots: 0,
        economy: 0,
        oversText: "0.0",
      };
      bowling.set(playerId, line);
    }
    return line;
  };

  const closePartnership = (endedByWicket?: number) => {
    if (!partnershipBatters) return;
    partnerships.push({
      number: partnershipNumber,
      batter1Id: partnershipBatters[0],
      batter2Id: partnershipBatters[1],
      runs: partnershipRuns,
      balls: partnershipBalls,
      isUnbroken: false,
      endedByWicket,
    });
    partnershipNumber += 1;
    partnershipRuns = 0;
    partnershipBalls = 0;
    partnershipBatters = null;
  };

  for (const delivery of deliveries) {
    const legalBefore = legalBalls;
    const countsAsBall = delivery.countsAsBall !== false;
    const isLegal = isLegalDelivery(delivery, rules) && countsAsBall;
    const overNumber = Math.floor(legalBefore / rules.ballsPerOver) + 1;
    const ballInOver = (legalBefore % rules.ballsPerOver) + 1;
    const total = deliveryTotal(delivery);
    const wide = delivery.wideRuns;
    const noBall = delivery.noBallRuns;
    const conceded = delivery.batterRuns + wide + noBall;

    touchBatter(delivery.strikerId);
    touchBatter(delivery.nonStrikerId);
    const strikerLine = touchBatter(delivery.strikerId);
    const bowlerLine = touchBowler(delivery.bowlerId);

    if (wide === 0 && countsAsBall) strikerLine.balls += 1;
    strikerLine.runs += delivery.batterRuns;
    if ((delivery.boundaryRuns ?? 0) === 4) strikerLine.fours += 1;
    if ((delivery.boundaryRuns ?? 0) === 6) strikerLine.sixes += 1;

    if (isLegal) bowlerLine.legalBalls += 1;
    bowlerLine.runs += conceded;
    if (wide > 0) bowlerLine.wides += 1;
    if (noBall > 0) bowlerLine.noBalls += 1;
    if (isLegal && conceded === 0) bowlerLine.dots += 1;

    runs += total;
    extras.wides += wide;
    extras.noBalls += noBall;
    extras.byes += delivery.byeRuns;
    extras.legByes += delivery.legByeRuns;
    extras.penalties += delivery.penaltyRuns;

    partnershipRuns += total - delivery.penaltyRuns;
    if (isLegal) partnershipBalls += 1;

    const over = overMap.get(overNumber) ?? {
      overNumber,
      bowlerIds: new Set<string>(),
      runs: 0,
      conceded: 0,
      wickets: 0,
      legalBalls: 0,
      deliveryCount: 0,
    };
    over.bowlerIds.add(delivery.bowlerId);
    over.runs += total;
    over.conceded += conceded;
    over.deliveryCount += 1;
    if (isLegal) over.legalBalls += 1;
    if (delivery.wicket && delivery.wicket.type !== "retired_hurt") {
      over.wickets += 1;
    }
    overMap.set(overNumber, over);

    const legalAfter = legalBefore + (isLegal ? 1 : 0);

    if (delivery.wicket) {
      const wicket = delivery.wicket;
      const dismissed = touchBatter(wicket.dismissedPlayerId);
      const isRetiredHurt = wicket.type === "retired_hurt";
      if (isRetiredHurt) {
        retiredHurt.add(dismissed.playerId);
        dismissed.status = "retired_hurt";
        dismissed.isNotOut = true;
        dismissed.dismissal = {
          type: wicket.type,
          bowlerId: null,
          fielderId: wicket.fielderId ?? null,
          notes: wicket.notes ?? null,
          overText: oversText(legalAfter, rules.ballsPerOver),
        };
        closePartnership();
      } else {
        wickets += 1;
        dismissed.status = "out";
        dismissed.isNotOut = false;
        dismissed.dismissal = {
          type: wicket.type,
          bowlerId: isBowlerCredited(wicket.type) ? delivery.bowlerId : null,
          fielderId:
            wicket.type === "caught_and_bowled"
              ? delivery.bowlerId
              : (wicket.fielderId ?? null),
          notes: wicket.notes ?? null,
          overText: oversText(legalAfter, rules.ballsPerOver),
        };
        if (isBowlerCredited(wicket.type)) bowlerLine.wickets += 1;
        fallOfWickets.push({
          wicketNumber: wickets,
          runs,
          legalBalls: legalAfter,
          overText: oversText(legalAfter, rules.ballsPerOver),
          batterId: dismissed.playerId,
          dismissalType: wicket.type,
        });
        closePartnership(wickets);
      }
    }

    // --- Strike / end rotation -------------------------------------------------
    const endedOver =
      isLegal && legalAfter > 0 && legalAfter % rules.ballsPerOver === 0;
    const rotation = rotateStrike({
      strikerId: delivery.strikerId,
      nonStrikerId: delivery.nonStrikerId,
      completedRuns: runsRunForStrike(delivery, rules.widePenalty),
      boundaryType:
        delivery.boundaryRuns === 4 || delivery.boundaryRuns === 6
          ? delivery.boundaryRuns
          : 0,
      isLegalDelivery: isLegal,
      isOverComplete: endedOver,
      dismissal: delivery.wicket
        ? {
            dismissedPlayerId: delivery.wicket.dismissedPlayerId,
            incomingBatterId: delivery.wicket.incomingBatterId ?? null,
          }
        : null,
    });

    const endStriker = rotation.strikerId;
    const endNonStriker = rotation.nonStrikerId;
    strikerId = endStriker;
    nonStrikerId = endNonStriker;

    if (delivery.wicket && endStriker && endNonStriker) {
      partnershipBatters = [endStriker, endNonStriker];
    } else if (!delivery.wicket && !partnershipBatters && endStriker && endNonStriker) {
      partnershipBatters = [endStriker, endNonStriker];
    }

    freeHit = freeHitAfterDelivery(rules, delivery, freeHit);
    legalBalls = legalAfter;
    lastDeliveryWasLegal = isLegal;
    if (endedOver) lastCompletedOverBowlerId = delivery.bowlerId;

    scoredDeliveries.push({
      delivery,
      overNumber,
      ballInOver,
      legalBallsBefore: legalBefore,
      legalBallsAfter: legalAfter,
      runs: total,
      isLegal,
      isBoundaryFour: (delivery.boundaryRuns ?? 0) === 4,
      isBoundarySix: (delivery.boundaryRuns ?? 0) === 6,
      endedOver,
      freeHit: delivery.isFreeHit ?? false,
    });
  }

  // Finalise the open partnership.
  if (partnershipBatters && strikerId && nonStrikerId) {
    partnerships.push({
      number: partnershipNumber,
      batter1Id: partnershipBatters[0],
      batter2Id: partnershipBatters[1],
      runs: partnershipRuns,
      balls: partnershipBalls,
      isUnbroken: true,
    });
  }

  // Over summaries and maidens.
  const overSummaries: OverSummary[] = [...overMap.values()]
    .sort((a, b) => a.overNumber - b.overNumber)
    .map((over) => {
      const singleBowler = over.bowlerIds.size === 1;
      const isMaiden =
        singleBowler &&
        over.legalBalls > 0 &&
        over.legalBalls === rules.ballsPerOver &&
        over.conceded === 0;
      if (isMaiden) {
        const id = [...over.bowlerIds][0];
        const line = bowling.get(id);
        if (line) line.maidens += 1;
      }
      return {
        overNumber: over.overNumber,
        bowlerId: [...over.bowlerIds][0] ?? "",
        runs: over.runs,
        conceded: over.conceded,
        wickets: over.wickets,
        legalBalls: over.legalBalls,
        isMaiden,
        deliveryCount: over.deliveryCount,
      };
    });

  extras.total =
    extras.wides +
    extras.noBalls +
    extras.byes +
    extras.legByes +
    extras.penalties;

  for (const id of [strikerId, nonStrikerId]) {
    if (!id) continue;
    const line = batting.get(id);
    if (line && line.status === "yet_to_bat") line.status = "not_out";
  }

  batting.forEach((line) => {
    line.strikeRate = strikeRate(line.runs, line.balls);
    if (line.status === "yet_to_bat") line.isNotOut = false;
    if (line.status === "not_out") line.isNotOut = true;
  });
  bowling.forEach((line) => {
    line.economy = economy(line.runs, line.legalBalls, rules.ballsPerOver);
    line.oversText = oversText(line.legalBalls, rules.ballsPerOver);
  });

  const availableBatters = battingIds.filter((id) => !retiredHurt.has(id)).length;
  const effectiveMaxWickets = Math.max(
    1,
    Math.min(
      input.maxWickets ?? rules.maxWickets,
      rules.maxWickets,
      availableBatters - 1,
    ),
  );
  const maxBalls =
    rules.oversPerInnings !== null
      ? rules.oversPerInnings * rules.ballsPerOver
      : null;
  const target = input.target ?? null;

  let isComplete = false;
  let completionReason: InningsCompletionReason | null = null;

  const applyCompletion = (
    condition: boolean,
    reason: InningsCompletionReason,
  ) => {
    if (!isComplete && condition) {
      isComplete = true;
      completionReason = reason;
    }
  };

  if (input.isForfeited) applyCompletion(true, "forfeiture");
  if (input.isDeclared) applyCompletion(true, "declaration");
  if (target !== null) applyCompletion(runs >= target, "target_reached");
  if (wickets >= effectiveMaxWickets) applyCompletion(true, "all_out");
  if (maxBalls !== null) applyCompletion(legalBalls >= maxBalls, "overs_completed");
  if (input.forceCompleteReason) applyCompletion(true, input.forceCompleteReason);
  if (retiredHurt.size > 0 && availableBatters < 2) {
    applyCompletion(true, "no_batters");
  }

  const lastDelivery = deliveries.at(-1) ?? null;
  const lastDeliveryBowlerId = lastDelivery?.bowlerId ?? null;

  /*
   * The delivery log is authoritative for the two ends. The only things it
   * cannot express are a batter brought in at a genuinely vacant end and an
   * explicit scorer end swap after the latest ball; both live on the innings
   * row. A vacancy is always filled from the row. The persisted pair only
   * overrides two occupied ends when the caller proves the override was
   * written after the latest delivery (`persistedEndsAuthoritative`), so a row
   * written before the rotation fix can never undo the log.
   */
  if (input.honorPersistedEnds && !isComplete) {
    const persistedStriker = input.strikerId ?? null;
    const persistedNonStriker = input.nonStrikerId ?? null;
    const stillAvailable = (id: string | null) => {
      if (!id) return false;
      const line = batting.get(id);
      return (
        Boolean(line) && line!.status !== "out" && line!.status !== "retired_hurt"
      );
    };
    const validStriker = stillAvailable(persistedStriker);
    const validNonStriker = stillAvailable(persistedNonStriker);
    if (
      input.persistedEndsAuthoritative &&
      validStriker &&
      validNonStriker &&
      persistedStriker !== persistedNonStriker
    ) {
      strikerId = persistedStriker;
      nonStrikerId = persistedNonStriker;
    } else {
      if (strikerId === null && validStriker) {
        strikerId = persistedStriker;
      }
      if (nonStrikerId === null && validNonStriker) {
        nonStrikerId = persistedNonStriker;
      }
    }
  }

  const overComplete =
    !isComplete &&
    Boolean(lastDelivery) &&
    lastDeliveryWasLegal &&
    legalBalls > 0 &&
    legalBalls % rules.ballsPerOver === 0;
  const awaitingNextBatter =
    !isComplete &&
    deliveries.length > 0 &&
    (strikerId === null || nonStrikerId === null);

  /*
   * The bowler for the *next* delivery is not always the bowler of the last
   * delivery:
   * - before the first ball, it is the persisted opening bowler;
   * - mid-over, it is the persisted (possibly changed) bowler;
   * - after an over, the persisted value is only valid when it is a new
   *   selection that obeys the consecutive-over and quota rules.
   */
  const persistedBowlerId = input.bowlerId ?? null;
  let bowlerId: string | null = null;
  let awaitingNextBowler = false;

  if (isComplete) {
    bowlerId = lastDeliveryBowlerId;
  } else if (deliveries.length === 0) {
    bowlerId = persistedBowlerId;
    awaitingNextBowler = !bowlerId;
  } else if (overComplete) {
    const consecutiveBlocked =
      !rules.allowConsecutiveOvers &&
      Boolean(lastCompletedOverBowlerId) &&
      persistedBowlerId === lastCompletedOverBowlerId;
    const quota = rules.maxOversPerBowler;
    const quotaBlocked =
      quota !== null &&
      Boolean(persistedBowlerId) &&
      (bowling.get(persistedBowlerId!)?.legalBalls ?? 0) >=
        quota * rules.ballsPerOver;
    const validSelection =
      Boolean(persistedBowlerId) &&
      bowling.has(persistedBowlerId!) &&
      !consecutiveBlocked &&
      !quotaBlocked;
    bowlerId = validSelection ? persistedBowlerId : null;
    awaitingNextBowler = !validSelection;
  } else {
    bowlerId = persistedBowlerId ?? lastDeliveryBowlerId;
    awaitingNextBowler = !bowlerId;
  }

  const lastOverBowlerId = overComplete
    ? (lastCompletedOverBowlerId ?? lastDeliveryBowlerId)
    : lastCompletedOverBowlerId;

  const phase: InningsPhase = isComplete
    ? "INNINGS_COMPLETE"
    : awaitingNextBatter
      ? "AWAITING_NEXT_BATTER"
      : overComplete && awaitingNextBowler
        ? "AWAITING_NEXT_BOWLER"
        : overComplete
          ? "OVER_COMPLETE"
          : deliveries.length === 0
            ? "READY"
            : "IN_PROGRESS";

  const nextOverNumber = isComplete
    ? null
    : overComplete
      ? Math.floor(legalBalls / rules.ballsPerOver) + 1
      : deliveries.length === 0
        ? 1
        : null;

  const requiredRuns =
    target !== null && !isComplete ? Math.max(0, target - runs) : null;
  const requiredBalls =
    target !== null && maxBalls !== null && !isComplete
      ? Math.max(0, maxBalls - legalBalls)
      : null;
  const currentRunRate = economy(runs, legalBalls, rules.ballsPerOver);
  const requiredRunRate =
    requiredRuns !== null && requiredBalls !== null && requiredBalls > 0
      ? Math.round(
          (requiredRuns / (requiredBalls / rules.ballsPerOver)) * 100,
        ) / 100
      : null;

  const allOut = isComplete && wickets >= effectiveMaxWickets;

  return {
    runs,
    wickets,
    legalBalls,
    oversText: oversText(legalBalls, rules.ballsPerOver),
    extras,
    batting: [...batting.values()].sort(
      (a, b) => a.battingPosition - b.battingPosition,
    ),
    bowling: [...bowling.values()],
    fallOfWickets,
    partnerships,
    overSummaries,
    scoredDeliveries,
    strikerId: allOut ? null : (strikerId ?? null),
    nonStrikerId: allOut ? null : (nonStrikerId ?? null),
    bowlerId,
    freeHit,
    overComplete,
    awaitingNextBowler,
    awaitingNextBatter,
    lastOverBowlerId,
    nextOverNumber,
    phase,
    needsNewBowler: awaitingNextBowler,
    isComplete,
    completionReason,
    target,
    requiredRuns,
    requiredBalls,
    currentRunRate,
    requiredRunRate,
    maxBalls,
    battersAvailable: availableBatters,
  };
}

function isBowlerCredited(type: WicketType): boolean {
  return BOWLER_CREDITED.has(type);
}
