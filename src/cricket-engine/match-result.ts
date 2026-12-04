import { effectiveMaxWickets, withRuleDefaults } from "./rules/types";
import type { CricketRules, InningsSide } from "./rules/types";
import type {
  MatchInningsSummary,
  MatchResult,
  MatchTeamInfo,
} from "./types";

export interface EvaluateMatchInput {
  rules: CricketRules;
  innings: MatchInningsSummary[];
  teams: MatchTeamInfo[];
  /** Home team id, used to resolve side-specific wicket caps. */
  homeTeamId?: string | null;
  manualResult?: {
    type: "draw" | "abandoned" | "tie" | "win";
    winnerTeamId?: string | null;
    text?: string | null;
  } | null;
}

function sideForTeam(
  teamId: string | null,
  homeTeamId?: string | null,
): InningsSide | null {
  if (!homeTeamId || !teamId) return null;
  return teamId === homeTeamId ? "home" : "away";
}

function teamName(teams: MatchTeamInfo[], id: string | null): string {
  return teams.find((t) => t.id === id)?.name ?? "Team";
}

/**
 * The wicket cap for a single innings. A short lineup is all out earlier than the
 * match-wide rule suggests, so result margins must use the innings cap.
 */
function inningsWicketCap(
  summary: MatchInningsSummary,
  rules: CricketRules,
  side: InningsSide | null = null,
): number {
  if (summary.battersAvailable === undefined) {
    const manual = rules.maxWicketsMode === "manual";
    const sideCap =
      !manual
        ? null
        : side === "home"
          ? rules.homeMaxWickets
          : side === "away"
            ? rules.awayMaxWickets
            : null;
    return Math.max(1, Math.min(rules.maxWickets, sideCap ?? rules.maxWickets));
  }
  return effectiveMaxWickets(rules, side, summary.battersAvailable);
}

function emptyResult(type: MatchResult["type"] = "none"): MatchResult {
  return {
    type,
    winnerTeamId: null,
    text: null,
    marginRuns: null,
    marginWickets: null,
    isInningsVictory: false,
  };
}

/** Aggregate runs and completed innings for one team. */
function aggregate(innings: MatchInningsSummary[], teamId: string) {
  const own = innings.filter((i) => i.battingTeamId === teamId);
  const completed = own.filter((i) => i.isComplete);
  return {
    runs: own.reduce((sum, i) => sum + i.runs, 0),
    completedCount: completed.length,
    inningsCount: own.length,
    completed,
  };
}

export function evaluateMatchResult(input: EvaluateMatchInput): MatchResult {
  const rules = withRuleDefaults(input.rules);
  const { innings, teams, manualResult } = input;
  const sorted = [...innings].sort((a, b) => a.inningsNumber - b.inningsNumber);

  if (manualResult) {
    if (manualResult.type === "draw") {
      return { ...emptyResult("draw"), text: manualResult.text ?? "Match drawn" };
    }
    if (manualResult.type === "abandoned") {
      return {
        ...emptyResult("abandoned"),
        text: manualResult.text ?? "Match abandoned",
      };
    }
    if (manualResult.type === "tie") {
      return { ...emptyResult("tie"), text: manualResult.text ?? "Match tied" };
    }
    if (manualResult.type === "win" && manualResult.winnerTeamId) {
      return {
        ...emptyResult("win"),
        winnerTeamId: manualResult.winnerTeamId,
        text:
          manualResult.text ??
          `${teamName(teams, manualResult.winnerTeamId)} won`,
      };
    }
  }

  // Forfeiture is decisive regardless of the score.
  const forfeited = sorted.find((i) => i.isForfeited);
  if (forfeited) {
    const winner = teams.find((t) => t.id !== forfeited.battingTeamId);
    if (winner) {
      return {
        ...emptyResult("win"),
        winnerTeamId: winner.id,
        text: `${winner.name} won by forfeiture`,
      };
    }
  }

  if (rules.totalInnings === 2 && rules.inningsPerTeam === 1) {
    return evaluateLimitedOvers(sorted, teams, rules, input.homeTeamId ?? null);
  }
  return evaluateTwoInnings(sorted, teams, rules, input.homeTeamId ?? null);
}

function evaluateLimitedOvers(
  sorted: MatchInningsSummary[],
  teams: MatchTeamInfo[],
  rules: CricketRules,
  homeTeamId: string | null,
): MatchResult {
  if (sorted.length < 2) return emptyResult();
  const first = sorted[0];
  const second = sorted[1];
  if (!first || !second) return emptyResult();
  if (!first.isComplete && !second.isComplete) return emptyResult();
  if (!second.isComplete && second.runs < (second.target ?? first.runs + 1)) {
    return emptyResult();
  }

  const firstTeam = teamName(teams, first.battingTeamId);
  const secondTeam = teamName(teams, second.battingTeamId);

  if (second.runs > first.runs) {
    const wicketsRemaining = Math.max(
      0,
      inningsWicketCap(second, rules, sideForTeam(second.battingTeamId, homeTeamId)) - second.wickets,
    );
    return {
      type: "win",
      winnerTeamId: second.battingTeamId,
      text:
        wicketsRemaining > 0
          ? `${secondTeam} won by ${wicketsRemaining} wicket${wicketsRemaining === 1 ? "" : "s"}`
          : `${secondTeam} won`,
      marginRuns: null,
      marginWickets: wicketsRemaining,
      isInningsVictory: false,
    };
  }
  if (second.runs === first.runs) {
    return {
      ...emptyResult("tie"),
      text: "Match tied",
    };
  }
  if (second.isComplete) {
    const margin = first.runs - second.runs;
    return {
      type: "win",
      winnerTeamId: first.battingTeamId,
      text: `${firstTeam} won by ${margin} run${margin === 1 ? "" : "s"}`,
      marginRuns: margin,
      marginWickets: null,
      isInningsVictory: false,
    };
  }
  return emptyResult();
}

function evaluateTwoInnings(
  sorted: MatchInningsSummary[],
  teams: MatchTeamInfo[],
  rules: CricketRules,
  homeTeamId: string | null,
): MatchResult {
  const completed = sorted.filter((i) => i.isComplete);
  if (completed.length < 2) return emptyResult();

  const teamIds = [...new Set(sorted.map((i) => i.battingTeamId))];
  if (teamIds.length < 2) return emptyResult();
  const [teamAId, teamBId] = teamIds;

  const a = aggregate(sorted, teamAId);
  const b = aggregate(sorted, teamBId);

  // A completed chase is always decisive.
  const chase = [...completed]
    .reverse()
    .find((i) => i.target !== null && i.runs >= (i.target ?? Infinity));
  if (chase) {
    const wicketsRemaining = Math.max(
      0,
      inningsWicketCap(chase, rules, sideForTeam(chase.battingTeamId, homeTeamId)) - chase.wickets,
    );
    return {
      type: "win",
      winnerTeamId: chase.battingTeamId,
      text:
        wicketsRemaining > 0
          ? `${teamName(teams, chase.battingTeamId)} won by ${wicketsRemaining} wicket${wicketsRemaining === 1 ? "" : "s"}`
          : `${teamName(teams, chase.battingTeamId)} won`,
      marginRuns: null,
      marginWickets: wicketsRemaining,
      isInningsVictory: false,
    };
  }

  // An innings victory: the leading side has completed fewer innings and the
  // side with more completed innings cannot catch up.
  if (a.completedCount !== b.completedCount) {
    const aLeads = a.runs > b.runs;
    const bLeads = b.runs > a.runs;
    if (aLeads && a.completedCount < b.completedCount) {
      return inningsVictory(teamAId, a.runs - b.runs, teams);
    }
    if (bLeads && b.completedCount < a.completedCount) {
      return inningsVictory(teamBId, b.runs - a.runs, teams);
    }
  }

  // The final scheduled innings has been completed.
  const finalInnings = sorted.find(
    (i) => i.inningsNumber === rules.totalInnings && i.isComplete,
  );
  if (finalInnings && completed.length >= rules.totalInnings) {
    if (a.runs === b.runs) {
      return { ...emptyResult("tie"), text: "Match tied" };
    }
    const winner = a.runs > b.runs ? teamAId : teamBId;
    const margin = Math.abs(a.runs - b.runs);
    return {
      type: "win",
      winnerTeamId: winner,
      text: `${teamName(teams, winner)} won by ${margin} run${margin === 1 ? "" : "s"}`,
      marginRuns: margin,
      marginWickets: null,
      isInningsVictory: false,
    };
  }

  return emptyResult();
}

function inningsVictory(
  winnerTeamId: string,
  margin: number,
  teams: MatchTeamInfo[],
): MatchResult {
  return {
    type: "win",
    winnerTeamId,
    text: `${teamName(teams, winnerTeamId)} won by an innings and ${margin} run${margin === 1 ? "" : "s"}`,
    marginRuns: margin,
    marginWickets: null,
    isInningsVictory: true,
  };
}

export interface FollowOnEligibility {
  eligible: boolean;
  leaderTeamId: string | null;
  trailerTeamId: string | null;
  lead: number;
  requiredLead: number;
  reason: string;
}

export function followOnEligibility(
  innings: MatchInningsSummary[],
  rulesInput: CricketRules,
): FollowOnEligibility {
  const rules = withRuleDefaults(rulesInput);
  const base: FollowOnEligibility = {
    eligible: false,
    leaderTeamId: null,
    trailerTeamId: null,
    lead: 0,
    requiredLead: rules.followOnLead,
    reason: "",
  };
  if (!rules.followOnEnabled || rules.inningsPerTeam !== 2) {
    return { ...base, reason: "Follow-on is disabled for this match." };
  }
  const first = innings.find((i) => i.inningsNumber === 1);
  const second = innings.find((i) => i.inningsNumber === 2);
  if (!first || !second) {
    return { ...base, reason: "Both first innings must be completed." };
  }
  if (!first.isComplete || !second.isComplete) {
    return { ...base, reason: "Both first innings must be completed." };
  }
  if (first.battingTeamId !== second.bowlingTeamId) {
    return { ...base, reason: "Innings order is inconsistent." };
  }
  const lead = first.runs - second.runs;
  if (lead < rules.followOnLead) {
    return {
      ...base,
      leaderTeamId: first.battingTeamId,
      trailerTeamId: second.battingTeamId,
      lead,
      reason: `Lead of ${lead} is below the ${rules.followOnLead}-run threshold.`,
    };
  }
  return {
    eligible: true,
    leaderTeamId: first.battingTeamId,
    trailerTeamId: second.battingTeamId,
    lead,
    requiredLead: rules.followOnLead,
    reason: `Lead of ${lead} meets the ${rules.followOnLead}-run threshold.`,
  };
}

export interface NextInningsSetup {
  inningsNumber: number;
  battingTeamId: string | null;
  bowlingTeamId: string | null;
  target: number | null;
}

/**
 * Work out who bats next. The fourth-innings target is the opponent's
 * aggregate minus the batting side's aggregate, plus one.
 */
export function nextInningsSetup(
  match: { homeTeamId: string; awayTeamId: string; followOnEnforced: boolean },
  innings: MatchInningsSummary[],
  rulesInput: CricketRules,
): NextInningsSetup {
  const rules = withRuleDefaults(rulesInput);
  const number = innings.length + 1;
  const empty: NextInningsSetup = {
    inningsNumber: number,
    battingTeamId: null,
    bowlingTeamId: null,
    target: null,
  };
  if (innings.length === 0) return { ...empty, inningsNumber: 1 };
  if (number > rules.totalInnings) return empty;

  const first = innings.find((i) => i.inningsNumber === 1);
  if (!first) return empty;
  const firstBatting = first.battingTeamId;
  const firstBowling = first.bowlingTeamId;
  const sideTeam = (side: InningsSide) =>
    side === "home" ? match.homeTeamId : match.awayTeamId;

  let battingTeamId: string | null = null;
  if (rules.inningsOrder && rules.inningsOrder.length >= number) {
    battingTeamId = sideTeam(rules.inningsOrder[number - 1] ?? "home");
  } else if (number === 2) {
    battingTeamId = firstBowling;
  } else if (rules.inningsPerTeam === 2) {
    // Test-style default: the third and fourth innings swap after a follow-on.
    if (number === 3) {
      battingTeamId = match.followOnEnforced ? firstBowling : firstBatting;
    } else {
      battingTeamId = match.followOnEnforced ? firstBatting : firstBowling;
    }
  } else {
    battingTeamId = number % 2 === 0 ? firstBowling : firstBatting;
  }

  if (!battingTeamId) return empty;
  const bowlingTeamId =
    battingTeamId === match.homeTeamId ? match.awayTeamId : match.homeTeamId;

  let target: number | null = null;
  if (number === rules.totalInnings) {
    const battingAggregate = innings
      .filter((i) => i.battingTeamId === battingTeamId)
      .reduce((sum, i) => sum + i.runs, 0);
    const bowlingAggregate = innings
      .filter((i) => i.battingTeamId === bowlingTeamId)
      .reduce((sum, i) => sum + i.runs, 0);
    const difference = bowlingAggregate - battingAggregate + 1;
    target = difference > 0 ? difference : null;
  }

  return {
    inningsNumber: number,
    battingTeamId,
    bowlingTeamId,
    target,
  };
}
