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
import type {
  BattingLine,
  BowlingLine,
  EngineDelivery,
  ExtrasBreakdown,
  FallOfWicket,
  InningsCompletionReason,
  InningsComputation,
  InningsInput,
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
  let needsNewBowler = deliveries.length === 0;

  const firstDelivery = deliveries[0];
  let strikerId: string | null =
    firstDelivery?.strikerId ?? input.strikerId ?? null;
  let nonStrikerId: string | null =
    firstDelivery?.nonStrikerId ?? input.nonStrikerId ?? null;
  let bowlerId: string | null =
    firstDelivery?.bowlerId ?? input.bowlerId ?? null;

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
    let endStriker: string | null = delivery.strikerId;
    let endNonStriker: string | null = delivery.nonStrikerId;
    const runsRun = runsRunForStrike(delivery, rules.widePenalty);
    if (runsRun % 2 === 1) {
      [endStriker, endNonStriker] = [endNonStriker, endStriker];
    }

    if (delivery.wicket) {
      const dismissedId = delivery.wicket.dismissedPlayerId;
      const incoming = delivery.wicket.incomingBatterId ?? null;
      if (dismissedId === endStriker) {
        endStriker = incoming;
      } else if (dismissedId === endNonStriker) {
        endNonStriker = incoming;
      }
    }

    // A new over is bowled from the other end.
    const endedOver =
      isLegal && legalAfter > 0 && legalAfter % rules.ballsPerOver === 0;
    if (endedOver) {
      [endStriker, endNonStriker] = [endNonStriker, endStriker];
    }

    strikerId = endStriker;
    nonStrikerId = endNonStriker;

    if (delivery.wicket && endStriker && endNonStriker) {
      partnershipBatters = [endStriker, endNonStriker];
    } else if (!delivery.wicket && !partnershipBatters && endStriker && endNonStriker) {
      partnershipBatters = [endStriker, endNonStriker];
    }

    freeHit = freeHitAfterDelivery(rules, delivery, freeHit);
    legalBalls = legalAfter;
    needsNewBowler = endedOver && legalAfter > 0;
    bowlerId = endedOver ? null : delivery.bowlerId;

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

  const finalBowlerId = isComplete ? (bowlerId ?? lastBowler(deliveries)) : bowlerId;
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
    strikerId:
      isComplete && wickets >= effectiveMaxWickets ? null : (strikerId ?? null),
    nonStrikerId:
      isComplete && wickets >= effectiveMaxWickets ? null : (nonStrikerId ?? null),
    bowlerId: isComplete ? finalBowlerId : bowlerId,
    freeHit,
    needsNewBowler: !isComplete && (needsNewBowler || !bowlerId),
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

function lastBowler(deliveries: EngineDelivery[]): string | null {
  for (let i = deliveries.length - 1; i >= 0; i -= 1) {
    return deliveries[i]?.bowlerId ?? null;
  }
  return null;
}
