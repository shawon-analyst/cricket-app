import {
  BOWLER_CREDITED,
  FREE_HIT_ALLOWED,
  NO_BALL_ALLOWED,
  WIDE_ALLOWED,
  WICKET_LABELS,
  type DeliveryInput,
  type DeliveryValidationContext,
  type ValidationResult,
  type WicketType,
} from "./types";

/** Total runs added to the team total by a delivery. */
export function deliveryTotal(input: Pick<
  DeliveryInput,
  "batterRuns" | "wideRuns" | "noBallRuns" | "byeRuns" | "legByeRuns" | "penaltyRuns"
>): number {
  return (
    input.batterRuns +
    input.wideRuns +
    input.noBallRuns +
    input.byeRuns +
    input.legByeRuns +
    input.penaltyRuns
  );
}

/** Wides and no-balls count as legal only when the competition says so. */
export function isLegalDelivery(
  input: Pick<DeliveryInput, "wideRuns" | "noBallRuns">,
  rules?: {
    widesCountAsLegalBall?: boolean;
    noBallsCountAsLegalBall?: boolean;
  },
): boolean {
  const wideLegal = rules?.widesCountAsLegalBall === true;
  const noBallLegal = rules?.noBallsCountAsLegalBall === true;
  return (input.wideRuns === 0 || wideLegal) && (input.noBallRuns === 0 || noBallLegal);
}

/**
 * Runs physically run by the batters, which is what determines strike rotation.
 * The wide/no-ball penalty itself is not "run", so it never changes the strike.
 */
export function runsRunForStrike(
  input: Pick<
    DeliveryInput,
    "batterRuns" | "wideRuns" | "noBallRuns" | "byeRuns" | "legByeRuns" | "penaltyRuns"
  >,
  widePenalty: number,
): number {
  const wideRunsRun =
    input.wideRuns > 0 ? Math.max(0, input.wideRuns - widePenalty) : 0;
  return (
    input.batterRuns +
    input.byeRuns +
    input.legByeRuns +
    wideRunsRun +
    // A no-ball penalty is not a run; batter/bye/leg-bye runs already included.
    0
  );
}

export function bowlerCredited(type: WicketType): boolean {
  return BOWLER_CREDITED.has(type);
}

export function allowedWicketTypes(options: {
  wide: boolean;
  noBall: boolean;
  freeHit: boolean;
}): Set<WicketType> {
  const all = new Set<WicketType>(Object.keys(WICKET_LABELS) as WicketType[]);
  let allowed = all;
  if (options.freeHit) {
    allowed = new Set([...allowed].filter((t) => FREE_HIT_ALLOWED.has(t)));
  } else if (options.noBall) {
    allowed = new Set([...allowed].filter((t) => NO_BALL_ALLOWED.has(t)));
  } else if (options.wide) {
    allowed = new Set([...allowed].filter((t) => WIDE_ALLOWED.has(t)));
  }
  const isNoBall = options.noBall;
  const isFreeHit = options.freeHit;
  if (isNoBall || isFreeHit) {
    // Stumped is not possible when the ball is not a fair delivery for this purpose.
    allowed.delete("stumped");
  }
  // Retirement is a between-deliveries event and is always available when enabled.
  allowed.add("retired_out");
  allowed.add("retired_hurt");
  return allowed;
}

export function freeHitAfterDelivery(
  rules: {
    freeHitAfterNoBall: boolean;
    widesCountAsLegalBall?: boolean;
    noBallsCountAsLegalBall?: boolean;
  },
  delivery: Pick<DeliveryInput, "noBallRuns" | "wideRuns">,
  wasFreeHit: boolean,
): boolean {
  if (!rules.freeHitAfterNoBall) return false;
  if (delivery.noBallRuns > 0) return true;
  // A free hit remains until the next legal delivery.
  if (wasFreeHit && !isLegalDelivery(delivery, rules)) return true;
  return false;
}

export function validateDelivery(
  input: DeliveryInput,
  context: DeliveryValidationContext,
): ValidationResult {
  const errors: string[] = [];
  const {
    rules,
    battingPlayerIds,
    bowlingPlayerIds,
    freeHit,
    legalBallsBefore,
  } = context;

  const ints: Array<[keyof DeliveryInput, number, string]> = [
    ["batterRuns", input.batterRuns, "Batter runs"],
    ["wideRuns", input.wideRuns, "Wide runs"],
    ["noBallRuns", input.noBallRuns, "No-ball runs"],
    ["byeRuns", input.byeRuns, "Bye runs"],
    ["legByeRuns", input.legByeRuns, "Leg-bye runs"],
    ["penaltyRuns", input.penaltyRuns, "Penalty runs"],
  ];
  for (const [key, value, label] of ints) {
    if (!Number.isInteger(value) || value < 0) {
      errors.push(`${label} must be a whole number of zero or more.`);
    }
    if (key === "batterRuns" && value > rules.maxBatterRuns) {
      errors.push(`Batter runs cannot exceed ${rules.maxBatterRuns}.`);
    }
  }

  if (input.wideRuns > 0 && input.noBallRuns > 0) {
    errors.push("A delivery cannot be both a wide and a no-ball. A no-ball overrides a wide call.");
  }
  if (input.wideRuns > 0 && input.wideRuns < rules.widePenalty) {
    errors.push(`A wide must include at least ${rules.widePenalty} penalty run(s).`);
  }
  if (input.noBallRuns > 0 && input.noBallRuns < rules.noBallPenalty) {
    errors.push(`A no-ball must include at least ${rules.noBallPenalty} penalty run(s).`);
  }
  if (input.wideRuns > 0 && (input.byeRuns > 0 || input.legByeRuns > 0)) {
    errors.push("Byes and leg byes are recorded as wide runs when the delivery is a wide.");
  }
  if (input.wideRuns > 0 && input.batterRuns > 0) {
    errors.push("Batter runs cannot be scored from a wide.");
  }
  if (rules.byesEnabled === false && input.byeRuns > 0) {
    errors.push("Byes are disabled by this match's rules.");
  }
  if (rules.legByesEnabled === false && input.legByeRuns > 0) {
    errors.push("Leg byes are disabled by this match's rules.");
  }
  if (rules.penaltyRunsEnabled === false && input.penaltyRuns > 0) {
    errors.push("Penalty runs are disabled by this match's rules.");
  }
  if (input.wicket?.type === "run_out" && rules.runOutEnabled === false) {
    errors.push("Run outs are disabled by this match's rules.");
  }
  if (input.noBallRuns === 0 && input.wideRuns === 0 && (input.batterRuns > 0 || input.byeRuns > 0 || input.legByeRuns > 0) && input.penaltyRuns > 0) {
    // Penalty runs may accompany a normal delivery; nothing to reject.
  }
  if (input.boundaryRuns) {
    if (![4, 6].includes(input.boundaryRuns) || input.boundaryRuns !== input.batterRuns) {
      errors.push("Boundary runs must be 4 or 6 and match the batter runs.");
    }
    if (input.wideRuns > 0) {
      errors.push("A boundary cannot be recorded from a wide.");
    }
  }

  if (!battingPlayerIds.includes(input.strikerId)) {
    errors.push("The striker is not in the batting team's squad.");
  }
  if (!battingPlayerIds.includes(input.nonStrikerId)) {
    errors.push("The non-striker is not in the batting team's squad.");
  }
  if (!bowlingPlayerIds.includes(input.bowlerId)) {
    errors.push("The bowler is not in the bowling team's squad.");
  }
  if (input.strikerId === input.nonStrikerId) {
    errors.push("Striker and non-striker must be different players.");
  }
  if (input.bowlerId === input.strikerId || input.bowlerId === input.nonStrikerId) {
    errors.push("The bowler cannot be one of the batters.");
  }

  // Bowler restrictions at the start of a new over.
  const startingNewOver = legalBallsBefore > 0 && legalBallsBefore % rules.ballsPerOver === 0;
  if (startingNewOver) {
    if (
      !rules.allowConsecutiveOvers &&
      context.lastOverBowlerId &&
      context.lastOverBowlerId === input.bowlerId
    ) {
      errors.push("A bowler cannot bowl consecutive overs.");
    }
    if (rules.maxOversPerBowler !== null && context.bowlingStats) {
      const line = context.bowlingStats.find((s) => s.playerId === input.bowlerId);
      if (line && line.legalBalls >= rules.maxOversPerBowler * rules.ballsPerOver) {
        errors.push(
          `The bowler has reached the ${rules.maxOversPerBowler}-over quota.`,
        );
      }
    }
  }

  if (input.wicket) {
    const allowed = allowedWicketTypes({
      wide: input.wideRuns > 0,
      noBall: input.noBallRuns > 0,
      freeHit,
    });
    if (!allowed.has(input.wicket.type)) {
      errors.push(
        `${WICKET_LABELS[input.wicket.type]} is not a valid dismissal on this delivery.`,
      );
    }
    const dismissed = input.wicket.dismissedPlayerId;
    if (dismissed !== input.strikerId && dismissed !== input.nonStrikerId) {
      errors.push("The dismissed player must be one of the two batters at the crease.");
    }
    if (
      !["run_out", "timed_out", "retired_out", "retired_hurt"].includes(
        input.wicket.type,
      ) &&
      dismissed !== input.strikerId
    ) {
      errors.push("Only the striker can be dismissed under this mode of dismissal.");
    }
    if (
      ["caught", "caught_and_bowled", "stumped"].includes(input.wicket.type) &&
      !input.wicket.fielderId &&
      input.wicket.type !== "caught_and_bowled"
    ) {
      errors.push("A fielder is required for this dismissal.");
    }
    if (input.wicket.fielderId && !bowlingPlayerIds.includes(input.wicket.fielderId)) {
      errors.push("The fielder must belong to the bowling team.");
    }
    if (input.wicket.type === "caught_and_bowled") {
      if (input.wicket.fielderId && input.wicket.fielderId !== input.bowlerId) {
        errors.push("A caught & bowled dismissal must credit the bowler as fielder.");
      }
    }
    if (
      input.wicket.type === "retired_hurt" &&
      !rules.allowRetiredHurt
    ) {
      errors.push("Retired hurt is disabled by this match's rules.");
    }
    if (
      input.wicket.incomingBatterId &&
      !battingPlayerIds.includes(input.wicket.incomingBatterId)
    ) {
      errors.push("The incoming batter is not in the batting squad.");
    }
    if (
      input.wicket.incomingBatterId &&
      [input.strikerId, input.nonStrikerId].includes(input.wicket.incomingBatterId)
    ) {
      errors.push("The incoming batter is already at the crease.");
    }
  }

  return { valid: errors.length === 0, errors };
}

export function validateBowlerChange(options: {
  rules: { ballsPerOver: number; maxOversPerBowler: number | null; allowConsecutiveOvers: boolean };
  newBowlerId: string;
  lastOverBowlerId?: string | null;
  atOverBoundary: boolean;
  bowlingStats: { playerId: string; legalBalls: number }[];
}): ValidationResult {
  const errors: string[] = [];
  const { rules, newBowlerId, lastOverBowlerId, atOverBoundary, bowlingStats } = options;
  if (
    atOverBoundary &&
    !rules.allowConsecutiveOvers &&
    lastOverBowlerId &&
    lastOverBowlerId === newBowlerId
  ) {
    errors.push("A bowler cannot bowl consecutive overs.");
  }
  if (rules.maxOversPerBowler !== null) {
    const line = bowlingStats.find((s) => s.playerId === newBowlerId);
    if (line && line.legalBalls >= rules.maxOversPerBowler * rules.ballsPerOver) {
      errors.push(`The bowler has reached the ${rules.maxOversPerBowler}-over quota.`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function oversText(legalBalls: number, ballsPerOver = 6): string {
  return `${Math.floor(legalBalls / ballsPerOver)}.${legalBalls % ballsPerOver}`;
}

export function strikeRate(runs: number, balls: number): number {
  if (balls <= 0) return 0;
  return Math.round((runs / balls) * 100 * 100) / 100;
}

export function economy(runs: number, legalBalls: number, ballsPerOver = 6): number {
  if (legalBalls <= 0) return 0;
  const overs = legalBalls / ballsPerOver;
  return Math.round((runs / overs) * 100) / 100;
}
