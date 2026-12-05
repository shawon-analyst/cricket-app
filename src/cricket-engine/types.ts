import type { CricketRules } from "./rules/types";

export type WicketType =
  | "bowled"
  | "caught"
  | "caught_and_bowled"
  | "lbw"
  | "run_out"
  | "stumped"
  | "hit_wicket"
  | "hit_ball_twice"
  | "obstructing_the_field"
  | "timed_out"
  | "retired_out"
  | "retired_hurt";

export const WICKET_LABELS: Record<WicketType, string> = {
  bowled: "Bowled",
  caught: "Caught",
  caught_and_bowled: "Caught & Bowled",
  lbw: "LBW",
  run_out: "Run Out",
  stumped: "Stumped",
  hit_wicket: "Hit Wicket",
  hit_ball_twice: "Hit the Ball Twice",
  obstructing_the_field: "Obstructing the Field",
  timed_out: "Timed Out",
  retired_out: "Retired Out",
  retired_hurt: "Retired Hurt",
};

/** Dismissals credited to the bowler (Law 21 / scorecard convention). */
export const BOWLER_CREDITED: ReadonlySet<WicketType> = new Set([
  "bowled",
  "caught",
  "caught_and_bowled",
  "lbw",
  "stumped",
  "hit_wicket",
]);

/** Dismissals that are not wickets in the innings total (retired hurt). */
export const NON_WICKET_EVENTS: ReadonlySet<WicketType> = new Set([
  "retired_hurt",
]);

/** Dismissals permitted when the delivery is a no-ball (Law 21.19). */
export const NO_BALL_ALLOWED: ReadonlySet<WicketType> = new Set([
  "run_out",
  "obstructing_the_field",
  "hit_ball_twice",
]);

/** Dismissals permitted on a free hit. */
export const FREE_HIT_ALLOWED: ReadonlySet<WicketType> = new Set([
  "run_out",
  "obstructing_the_field",
  "hit_ball_twice",
]);

/** Dismissals permitted from a wide. Stumping and hit wicket remain possible. */
export const WIDE_ALLOWED: ReadonlySet<WicketType> = new Set([
  "run_out",
  "stumped",
  "hit_wicket",
  "obstructing_the_field",
  "hit_ball_twice",
]);

export interface WicketInfo {
  type: WicketType;
  dismissedPlayerId: string;
  fielderId?: string | null;
  incomingBatterId?: string | null;
  notes?: string | null;
}

export interface EngineDelivery {
  id?: string;
  sequence: number;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  batterRuns: number;
  /** 4 or 6 when the runs came from a boundary; 0 for running/custom runs. */
  boundaryRuns?: number;
  wideRuns: number;
  noBallRuns: number;
  byeRuns: number;
  legByeRuns: number;
  penaltyRuns: number;
  isFreeHit?: boolean;
  /** Retirement events are stored in the delivery log but do not consume a ball. */
  countsAsBall?: boolean;
  wicket?: WicketInfo | null;
  isVoided?: boolean;
}

export interface DeliveryInput {
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  batterRuns: number;
  boundaryRuns?: number;
  wideRuns: number;
  noBallRuns: number;
  byeRuns: number;
  legByeRuns: number;
  penaltyRuns: number;
  wicket?: {
    type: WicketType;
    dismissedPlayerId: string;
    fielderId?: string | null;
    incomingBatterId?: string | null;
    notes?: string | null;
  } | null;
}

export interface DeliveryValidationContext {
  rules: CricketRules;
  battingPlayerIds: string[];
  bowlingPlayerIds: string[];
  freeHit: boolean;
  legalBallsBefore: number;
  lastOverBowlerId?: string | null;
  bowlingStats?: { playerId: string; legalBalls: number; wickets: number }[];
  availableBatters?: number;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export interface BatterDismissal {
  type: WicketType;
  bowlerId?: string | null;
  fielderId?: string | null;
  notes?: string | null;
  overText?: string;
}

export type BatterStatus = "not_out" | "out" | "retired_hurt" | "yet_to_bat";

export interface BattingLine {
  playerId: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  status: BatterStatus;
  dismissal: BatterDismissal | null;
  isNotOut: boolean;
  battingPosition: number;
  strikeRate: number;
}

export interface BowlingLine {
  playerId: string;
  legalBalls: number;
  runs: number;
  wickets: number;
  maidens: number;
  wides: number;
  noBalls: number;
  dots: number;
  economy: number;
  oversText: string;
}

export interface ExtrasBreakdown {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  penalties: number;
  total: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  runs: number;
  legalBalls: number;
  overText: string;
  batterId: string;
  dismissalType: WicketType;
}

export interface Partnership {
  number: number;
  batter1Id: string;
  batter2Id: string;
  runs: number;
  balls: number;
  isUnbroken: boolean;
  endedByWicket?: number;
}

export interface OverSummary {
  overNumber: number;
  bowlerId: string;
  runs: number;
  conceded: number;
  wickets: number;
  legalBalls: number;
  isMaiden: boolean;
  deliveryCount: number;
}

export type InningsCompletionReason =
  | "all_out"
  | "overs_completed"
  | "target_reached"
  | "declaration"
  | "forfeiture"
  | "no_batters"
  | "match_ended"
  | "manual";

export interface ScoredDelivery {
  delivery: EngineDelivery;
  overNumber: number;
  ballInOver: number;
  legalBallsBefore: number;
  legalBallsAfter: number;
  runs: number;
  isLegal: boolean;
  isBoundaryFour: boolean;
  isBoundarySix: boolean;
  endedOver: boolean;
  freeHit: boolean;
}

/**
 * Derived innings state-machine phase. The persisted innings status remains
 * `upcoming` / `in_progress` / `completed`; this finer phase is computed from
 * the delivery log plus the currently selected players.
 */
export type InningsPhase =
  | "READY"
  | "IN_PROGRESS"
  | "OVER_COMPLETE"
  | "AWAITING_NEXT_BOWLER"
  | "AWAITING_NEXT_BATTER"
  | "INNINGS_COMPLETE"
  | "MATCH_COMPLETE";

export interface InningsInput {
  rules: CricketRules;
  battingPlayerIds: string[];
  bowlingPlayerIds: string[];
  deliveries: EngineDelivery[];
  target?: number | null;
  isDeclared?: boolean;
  isForfeited?: boolean;
  forceCompleteReason?: InningsCompletionReason | null;
  /** Known players at the crease (manual overrides). */
  strikerId?: string | null;
  nonStrikerId?: string | null;
  bowlerId?: string | null;
  /**
   * When true, a genuinely vacant end is filled from the supplied
   * `strikerId`/`nonStrikerId` (a batter brought in after a wicket).
   */
  honorPersistedEnds?: boolean;
  /**
   * When true, the supplied `strikerId`/`nonStrikerId` are the authoritative
   * current ends even when the delivery log already has two batters. This is
   * only set for an explicit scorer override (a manual end swap) recorded
   * after the latest delivery; a stale row never wins over the log.
   */
  persistedEndsAuthoritative?: boolean;
  includeVoided?: boolean;
  /** Side-specific manual wicket cap for this innings. */
  maxWickets?: number;
}

export interface InningsComputation {
  runs: number;
  wickets: number;
  legalBalls: number;
  oversText: string;
  extras: ExtrasBreakdown;
  batting: BattingLine[];
  bowling: BowlingLine[];
  fallOfWickets: FallOfWicket[];
  partnerships: Partnership[];
  overSummaries: OverSummary[];
  scoredDeliveries: ScoredDelivery[];
  strikerId: string | null;
  nonStrikerId: string | null;
  bowlerId: string | null;
  freeHit: boolean;
  /** True once the last legal ball completed an over and the innings continues. */
  overComplete: boolean;
  /** True when a new over is waiting for a valid bowler selection. */
  awaitingNextBowler: boolean;
  /** True when a wicket has vacated an end and no incoming batter is recorded. */
  awaitingNextBatter: boolean;
  /** Bowler who bowled the over that just completed (for the over summary). */
  lastOverBowlerId: string | null;
  /** 1-based number of the over that will be bowled next, when known. */
  nextOverNumber: number | null;
  /** Derived state-machine phase; see `InningsPhase`. */
  phase: InningsPhase;
  /** Backwards-compatible alias of `awaitingNextBowler`. */
  needsNewBowler: boolean;
  isComplete: boolean;
  completionReason: InningsCompletionReason | null;
  target: number | null;
  requiredRuns: number | null;
  requiredBalls: number | null;
  currentRunRate: number;
  requiredRunRate: number | null;
  maxBalls: number | null;
  battersAvailable: number;
}

export type MatchResultType = "win" | "tie" | "draw" | "abandoned" | "none";

export interface MatchResult {
  type: MatchResultType;
  winnerTeamId: string | null;
  text: string | null;
  marginRuns: number | null;
  marginWickets: number | null;
  isInningsVictory: boolean;
}

export interface MatchInningsSummary {
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  isComplete: boolean;
  completionReason: InningsCompletionReason | null;
  target: number | null;
  isDeclared: boolean;
  isForfeited: boolean;
  /** Batters still eligible to bat, used to cap wickets for short lineups. */
  battersAvailable?: number;
}

export interface MatchTeamInfo {
  id: string;
  name: string;
  shortName: string;
}
