/**
 * Rule configuration for the cricket engine.
 *
 * Defaults follow the MCC Laws of Cricket (2017 Code, 4th Edition 2026) and
 * the ICC playing conditions for the selected format. Every competition-level
 * variation is configurable so the engine is not tied to one tournament.
 */

export type MatchFormat = "T10" | "T20" | "ODI" | "TEST" | "CUSTOM";

export type InningsSide = "home" | "away";

export interface CricketRules {
  /** Legal deliveries in an over. Laws permit 6; custom competitions may vary. */
  ballsPerOver: number;
  /** Overs per innings. `null` means unlimited (first-class / Test). */
  oversPerInnings: number | null;
  /** Innings each team is scheduled to bat (1 for limited overs, 2 for Test). */
  inningsPerTeam: number;
  /** Total scheduled team innings (1–8). Custom matches may use odd totals. */
  totalInnings: number;
  /** Maximum wickets that end an innings (subject to available batters). */
  maxWickets: number;
  /** Scheduled match days. */
  maxDays: number;
  /** Runs added for a wide. ICC standard is 1. */
  widePenalty: number;
  /** Runs added for a no-ball. ICC standard is 1. */
  noBallPenalty: number;
  /** Whether a wide is counted as one of the six legal balls in an over. */
  widesCountAsLegalBall: boolean;
  /** Whether a no-ball is counted as one of the six legal balls in an over. */
  noBallsCountAsLegalBall: boolean;
  /** Free hit after a no-ball (T20/ODI = true, Test = false by default). */
  freeHitAfterNoBall: boolean;
  /** Byes can be recorded when true. */
  byesEnabled: boolean;
  /** Leg byes can be recorded when true. */
  legByesEnabled: boolean;
  /** Penalty runs can be recorded when true. */
  penaltyRunsEnabled: boolean;
  /** Run-out dismissals can be recorded when true. */
  runOutEnabled: boolean;
  /** Bowler over quota; `null` for unlimited. */
  maxOversPerBowler: number | null;
  /** Laws 17.6: a bowler may not bowl consecutive overs. */
  allowConsecutiveOvers: boolean;
  /** Optional powerplay window. Scoring is unchanged; the window is displayed. */
  powerplayEnabled: boolean;
  /** Overs in the powerplay. `null` when disabled. */
  powerplayOvers: number | null;
  /** Test declarations. */
  declarationEnabled: boolean;
  /** Follow-on available in two-innings matches. */
  followOnEnabled: boolean;
  /** Lead required to enforce the follow-on. ICC: 200 (5-day), 150 (4-day), 100 (3-day). */
  followOnLead: number;
  /** Super Over is exposed as an optional feature; scoring is outside the main innings engine. */
  superOverEnabled: boolean;
  /** Highest single-batter run value accepted (custom entries). */
  maxBatterRuns: number;
  /** Permit a batter to retire hurt (not a wicket). */
  allowRetiredHurt: boolean;
  /** Required scoring correction reason is configured in the application layer. */
  correctionReasonRequired: boolean;
  /**
   * Automatic (`auto`) derives the cap from each lineup; `manual` uses the
   * per-side values below so a competition can stop an innings early.
   */
  maxWicketsMode: "auto" | "manual";
  /** Manual wicket cap for the home side. `null` falls back to the lineup cap. */
  homeMaxWickets: number | null;
  /** Manual wicket cap for the away side. `null` falls back to the lineup cap. */
  awayMaxWickets: number | null;
  /**
   * Optional explicit batting order for every scheduled innings. Innings 1 is
   * always decided by the toss; entries from 2 onward are honoured when set.
   */
  inningsOrder: InningsSide[] | null;
}

export const FORMAT_LABELS: Record<MatchFormat, string> = {
  T10: "T10",
  T20: "T20",
  ODI: "ODI",
  TEST: "Test Match",
  CUSTOM: "Custom",
};

const base: CricketRules = {
  ballsPerOver: 6,
  oversPerInnings: 20,
  inningsPerTeam: 1,
  totalInnings: 2,
  maxWickets: 10,
  maxDays: 1,
  widePenalty: 1,
  noBallPenalty: 1,
  widesCountAsLegalBall: false,
  noBallsCountAsLegalBall: false,
  freeHitAfterNoBall: true,
  byesEnabled: true,
  legByesEnabled: true,
  penaltyRunsEnabled: true,
  runOutEnabled: true,
  maxOversPerBowler: 4,
  allowConsecutiveOvers: false,
  powerplayEnabled: false,
  powerplayOvers: null,
  declarationEnabled: false,
  followOnEnabled: false,
  followOnLead: 200,
  superOverEnabled: true,
  maxBatterRuns: 6,
  allowRetiredHurt: true,
  correctionReasonRequired: true,
  maxWicketsMode: "auto",
  homeMaxWickets: null,
  awayMaxWickets: null,
  inningsOrder: null,
};

export const FORMAT_PRESETS: Record<MatchFormat, CricketRules> = {
  T10: {
    ...base,
    oversPerInnings: 10,
    maxOversPerBowler: 2,
  },
  T20: {
    ...base,
    oversPerInnings: 20,
    maxOversPerBowler: 4,
  },
  ODI: {
    ...base,
    oversPerInnings: 50,
    maxOversPerBowler: 10,
  },
  TEST: {
    ...base,
    oversPerInnings: null,
    inningsPerTeam: 2,
    totalInnings: 4,
    maxDays: 5,
    maxOversPerBowler: null,
    freeHitAfterNoBall: false,
    declarationEnabled: true,
    followOnEnabled: true,
    followOnLead: 200,
    superOverEnabled: false,
    maxBatterRuns: 6,
  },
  CUSTOM: {
    ...base,
  },
};

export interface FormatPresetMeta {
  format: MatchFormat;
  label: string;
  description: string;
  overs: number | null;
  days: number;
  inningsPerTeam: number;
  totalInnings: number;
  accent: string;
}

export const FORMAT_META: FormatPresetMeta[] = [
  {
    format: "T10",
    label: "T10",
    description: "Ten-over sprint. Maximum two overs per bowler.",
    overs: 10,
    days: 1,
    inningsPerTeam: 1,
    totalInnings: 2,
    accent: "#F59E0B",
  },
  {
    format: "T20",
    label: "T20",
    description: "Twenty overs. Four-over bowler quota and free hits.",
    overs: 20,
    days: 1,
    inningsPerTeam: 1,
    totalInnings: 2,
    accent: "#38BDF8",
  },
  {
    format: "ODI",
    label: "ODI",
    description: "Fifty overs per side with a ten-over bowler quota.",
    overs: 50,
    days: 1,
    inningsPerTeam: 1,
    totalInnings: 2,
    accent: "#B8F34A",
  },
  {
    format: "TEST",
    label: "Test Match",
    description: "Four innings, declarations, follow-on and draws.",
    overs: null,
    days: 5,
    inningsPerTeam: 2,
    totalInnings: 4,
    accent: "#F43F5E",
  },
  {
    format: "CUSTOM",
    label: "Custom",
    description: "Build innings, overs, wickets and rules from scratch.",
    overs: 20,
    days: 1,
    inningsPerTeam: 1,
    totalInnings: 2,
    accent: "#A78BFA",
  },
];

export function presetFor(format: MatchFormat): CricketRules {
  return { ...FORMAT_PRESETS[format] };
}

/**
 * A side can lose one fewer wicket than the number of players in its lineup.
 * Five players means four wickets; eleven means ten. The value is capped at
 * eleven because the rules schema treats eleven as the absolute ceiling.
 */
export function maxWicketsForLineup(playingPlayers: number): number {
  const players = Math.floor(Number.isFinite(playingPlayers) ? playingPlayers : 0);
  return Math.max(1, Math.min(11, players - 1));
}

/** Fill defaults for rules stored before newer configuration fields existed. */
export function withRuleDefaults(
  rules: Partial<CricketRules> | null | undefined,
): CricketRules {
  const merged = { ...base, ...(rules ?? {}) };
  if (!Array.isArray(merged.inningsOrder)) merged.inningsOrder = null;
  return merged;
}

/**
 * Merge format presets with explicit overrides without silently rewriting a
 * custom total. Total innings is authoritative when supplied; otherwise the
 * per-team value derives the total.
 */
export function normalizeRules(
  format: MatchFormat,
  overrides: Partial<CricketRules> | null | undefined,
): CricketRules {
  const merged = withRuleDefaults({ ...presetFor(format), ...(overrides ?? {}) });
  const totalProvided = overrides?.totalInnings !== undefined;
  const perTeamProvided = overrides?.inningsPerTeam !== undefined;

  if (totalProvided) {
    merged.totalInnings = Math.max(1, Math.min(8, Math.round(merged.totalInnings)));
    merged.inningsPerTeam = Math.max(1, Math.ceil(merged.totalInnings / 2));
  } else if (perTeamProvided) {
    merged.inningsPerTeam = Math.max(1, Math.min(4, Math.round(merged.inningsPerTeam)));
    merged.totalInnings = merged.inningsPerTeam * 2;
  }

  if (merged.inningsOrder) {
    merged.inningsOrder = merged.inningsOrder.slice(0, merged.totalInnings);
  }
  return merged;
}

export type RuleIssueField =
  | keyof CricketRules
  | "inningsOrder"
  | "lineups";

export interface RuleIssue {
  field: RuleIssueField;
  message: string;
}

export interface RuleValidationResult {
  valid: boolean;
  errors: string[];
  issues: RuleIssue[];
}

function result(issues: RuleIssue[]): RuleValidationResult {
  return {
    valid: issues.length === 0,
    errors: issues.map((issue) => issue.message),
    issues,
  };
}

export function validateRules(rules: CricketRules): RuleValidationResult {
  const issues: RuleIssue[] = [];
  const push = (field: RuleIssueField, message: string) => {
    issues.push({ field, message });
  };

  if (
    !Number.isInteger(rules.ballsPerOver) ||
    rules.ballsPerOver < 1 ||
    rules.ballsPerOver > 12
  ) {
    push("ballsPerOver", "Balls per over must be a whole number between 1 and 12.");
  }
  if (
    !Number.isInteger(rules.totalInnings) ||
    rules.totalInnings < 1 ||
    rules.totalInnings > 8
  ) {
    push("totalInnings", "Total innings must be a whole number between 1 and 8.");
  }
  if (
    !Number.isInteger(rules.inningsPerTeam) ||
    rules.inningsPerTeam < 1 ||
    rules.inningsPerTeam > 4
  ) {
    push("inningsPerTeam", "Innings per team must be between 1 and 4.");
  } else if (
    Number.isInteger(rules.totalInnings) &&
    rules.inningsPerTeam !== Math.ceil(rules.totalInnings / 2)
  ) {
    push(
      "inningsPerTeam",
      "Innings per team must cover the scheduled total innings.",
    );
  }
  if (
    rules.oversPerInnings !== null &&
    (!Number.isInteger(rules.oversPerInnings) ||
      rules.oversPerInnings < 1 ||
      rules.oversPerInnings > 999)
  ) {
    push("oversPerInnings", "Overs per innings must be a positive whole number, or unlimited.");
  }
  if (
    !Number.isInteger(rules.maxWickets) ||
    rules.maxWickets < 1 ||
    rules.maxWickets > 11
  ) {
    push("maxWickets", "Maximum wickets must be between 1 and 11.");
  }
  if (!Number.isInteger(rules.maxDays) || rules.maxDays < 1 || rules.maxDays > 10) {
    push("maxDays", "Match days must be between 1 and 10.");
  }
  if (
    !Number.isInteger(rules.widePenalty) ||
    rules.widePenalty < 1 ||
    rules.widePenalty > 10
  ) {
    push("widePenalty", "Wide penalty must be between 1 and 10 runs.");
  }
  if (
    !Number.isInteger(rules.noBallPenalty) ||
    rules.noBallPenalty < 0 ||
    rules.noBallPenalty > 10
  ) {
    push("noBallPenalty", "No-ball penalty must be between 0 and 10 runs.");
  }
  if (rules.maxOversPerBowler !== null) {
    if (!Number.isInteger(rules.maxOversPerBowler) || rules.maxOversPerBowler < 1) {
      push("maxOversPerBowler", "Bowler over quota must be a positive whole number, or unlimited.");
    }
    if (
      rules.oversPerInnings !== null &&
      Number.isInteger(rules.maxOversPerBowler) &&
      rules.maxOversPerBowler > rules.oversPerInnings
    ) {
      push("maxOversPerBowler", "Bowler over quota cannot exceed the innings over limit.");
    }
  }
  if (rules.powerplayEnabled) {
    if (
      rules.powerplayOvers === null ||
      !Number.isInteger(rules.powerplayOvers) ||
      rules.powerplayOvers < 1
    ) {
      push("powerplayOvers", "Powerplay overs must be a positive whole number.");
    } else if (
      rules.oversPerInnings !== null &&
      rules.powerplayOvers > rules.oversPerInnings
    ) {
      push("powerplayOvers", "Powerplay overs cannot exceed the innings over limit.");
    }
  }
  if (rules.followOnEnabled) {
    if (!Number.isInteger(rules.followOnLead) || rules.followOnLead < 1) {
      push("followOnLead", "Follow-on lead must be a positive whole number.");
    }
    if (rules.inningsPerTeam !== 2) {
      push("followOnEnabled", "Follow-on is only valid when each team bats twice.");
    }
  }
  if (rules.declarationEnabled && rules.inningsPerTeam !== 2) {
    push("declarationEnabled", "Declarations are only valid when each team bats twice.");
  }
  if (rules.maxBatterRuns < 6 || rules.maxBatterRuns > 10) {
    push("maxBatterRuns", "Maximum batter runs must be between 6 and 10.");
  }

  if (rules.maxWicketsMode === "manual" && rules.homeMaxWickets !== null) {
    if (
      !Number.isInteger(rules.homeMaxWickets) ||
      rules.homeMaxWickets < 1 ||
      rules.homeMaxWickets > 11
    ) {
      push("homeMaxWickets", "Team A maximum wickets must be between 1 and 11.");
    } else if (rules.maxWickets < rules.homeMaxWickets) {
      push("maxWickets", "Match maximum wickets must cover Team A's wicket cap.");
    }
  }
  if (rules.maxWicketsMode === "manual" && rules.awayMaxWickets !== null) {
    if (
      !Number.isInteger(rules.awayMaxWickets) ||
      rules.awayMaxWickets < 1 ||
      rules.awayMaxWickets > 11
    ) {
      push("awayMaxWickets", "Team B maximum wickets must be between 1 and 11.");
    } else if (rules.maxWickets < rules.awayMaxWickets) {
      push("maxWickets", "Match maximum wickets must cover Team B's wicket cap.");
    }
  }

  if (rules.inningsOrder) {
    const order = rules.inningsOrder;
    if (order.length !== rules.totalInnings) {
      push(
        "inningsOrder",
        `Innings order needs exactly ${rules.totalInnings} entr${rules.totalInnings === 1 ? "y" : "ies"}.`,
      );
    }
    if (order.some((side) => side !== "home" && side !== "away")) {
      push("inningsOrder", "Every innings must be assigned to Team A or Team B.");
    }
    if (
      rules.totalInnings >= 2 &&
      (!order.includes("home") || !order.includes("away"))
    ) {
      push("inningsOrder", "Both teams must bat at least once.");
    }
    const homeCount = order.filter((side) => side === "home").length;
    const awayCount = order.filter((side) => side === "away").length;
    if (homeCount > rules.inningsPerTeam) {
      push("inningsOrder", "Team A cannot bat more innings than the match allows.");
    }
    if (awayCount > rules.inningsPerTeam) {
      push("inningsOrder", "Team B cannot bat more innings than the match allows.");
    }
  }

  return result(issues);
}

/**
 * Rules validation that also knows the two lineups. A manual wicket cap can
 * never exceed the number of batters available to that side.
 */
export function validateRulesForLineups(
  rules: CricketRules,
  homePlayers: number,
  awayPlayers: number,
): RuleValidationResult {
  const base = validateRules(rules);
  const issues = [...base.issues];
  const homeCap = Math.max(1, homePlayers - 1);
  const awayCap = Math.max(1, awayPlayers - 1);

  if (homePlayers < 2) {
    issues.push({ field: "lineups", message: "Team A needs at least 2 players." });
  }
  if (awayPlayers < 2) {
    issues.push({ field: "lineups", message: "Team B needs at least 2 players." });
  }
  if (rules.maxWickets > Math.max(homeCap, awayCap)) {
    issues.push({
      field: "maxWickets",
      message: `Maximum wickets cannot exceed eligible batting players (up to ${Math.max(homeCap, awayCap)}).`,
    });
  }
  if (
    rules.maxWicketsMode === "manual" &&
    rules.homeMaxWickets !== null &&
    rules.homeMaxWickets > homeCap
  ) {
    issues.push({
      field: "homeMaxWickets",
      message: `Team A maximum wickets cannot exceed ${homeCap} for ${homePlayers} players.`,
    });
  }
  if (
    rules.maxWicketsMode === "manual" &&
    rules.awayMaxWickets !== null &&
    rules.awayMaxWickets > awayCap
  ) {
    issues.push({
      field: "awayMaxWickets",
      message: `Team B maximum wickets cannot exceed ${awayCap} for ${awayPlayers} players.`,
    });
  }

  return result(issues);
}

/** Effective wicket cap for one innings, including a manual side override. */
export function effectiveMaxWickets(
  rules: CricketRules,
  side: InningsSide | null,
  availableBatters: number,
): number {
  const manual = rules.maxWicketsMode === "manual";
  const sideCap = !manual
    ? null
    : side === "home"
      ? rules.homeMaxWickets
      : side === "away"
        ? rules.awayMaxWickets
        : null;
  return Math.max(
    1,
    Math.min(
      rules.maxWickets,
      sideCap ?? rules.maxWickets,
      Math.max(1, availableBatters - 1),
    ),
  );
}

/** ICC follow-on thresholds keyed by scheduled days. */
export function defaultFollowOnLead(days: number): number {
  if (days >= 5) return 200;
  if (days === 4) return 150;
  if (days === 3) return 100;
  return 0;
}
