import { describe, expect, it } from "vitest";
import {
  computeInnings,
  effectiveMaxWickets,
  evaluateMatchResult,
  maxWicketsForLineup,
  nextInningsSetup,
  normalizeRules,
  presetFor,
  validateRulesForLineups,
  type CricketRules,
  type EngineDelivery,
  type MatchInningsSummary,
} from "@/cricket-engine";

function customRules(overrides: Partial<CricketRules> = {}): CricketRules {
  return normalizeRules("CUSTOM", {
    totalInnings: 2,
    inningsPerTeam: 1,
    oversPerInnings: 20,
    ballsPerOver: 6,
    ...overrides,
  });
}

function ball(
  sequence: number,
  strikerId: string,
  nonStrikerId: string,
  bowlerId: string,
  runs: number,
  wicket?: { type: "bowled"; dismissedPlayerId: string },
): EngineDelivery {
  return {
    sequence,
    strikerId,
    nonStrikerId,
    bowlerId,
    batterRuns: runs,
    wideRuns: 0,
    noBallRuns: 0,
    byeRuns: 0,
    legByeRuns: 0,
    penaltyRuns: 0,
    wicket: wicket
      ? {
          type: wicket.type,
          dismissedPlayerId: wicket.dismissedPlayerId,
          incomingBatterId: null,
        }
      : null,
  };
}

function summary(
  inningsNumber: number,
  battingTeamId: string,
  bowlingTeamId: string,
  runs: number,
  wickets: number,
  isComplete: boolean,
): MatchInningsSummary {
  return {
    inningsNumber,
    battingTeamId,
    bowlingTeamId,
    runs,
    wickets,
    legalBalls: 6,
    isComplete,
    completionReason: isComplete ? "all_out" : null,
    target: null,
    isDeclared: false,
    isForfeited: false,
    battersAvailable: 3,
  };
}

describe("custom match configuration", () => {
  it.each([
    [3, 2],
    [5, 4],
    [7, 6],
    [11, 10],
  ])(
    "accepts a %i-player lineup and derives a %i-wicket cap",
    (players, wickets) => {
      const rules = customRules({ maxWickets: maxWicketsForLineup(players) });
      const check = validateRulesForLineups(rules, players, players);
      expect(check.valid).toBe(true);
      expect(rules.maxWickets).toBe(wickets);
    },
  );

  it("accepts three players per side, twenty overs and two innings", () => {
    const rules = customRules({ maxWickets: 2, oversPerInnings: 20 });
    const check = validateRulesForLineups(rules, 3, 3);
    expect(check.valid).toBe(true);
    expect(rules.ballsPerOver).toBe(6);
    expect(rules.totalInnings).toBe(2);
  });

  it("accepts three players per side over four innings", () => {
    const rules = customRules({
      totalInnings: 4,
      inningsPerTeam: 2,
      maxWickets: 2,
    });
    expect(rules.totalInnings).toBe(4);
    expect(rules.inningsPerTeam).toBe(2);
    expect(validateRulesForLineups(rules, 3, 3).valid).toBe(true);
  });

  it("preserves a three-innings custom schedule instead of forcing four", () => {
    const rules = customRules({ totalInnings: 3, maxWickets: maxWicketsForLineup(5) });
    expect(rules.totalInnings).toBe(3);
    expect(rules.inningsPerTeam).toBe(2);
    expect(validateRulesForLineups(rules, 5, 5).valid).toBe(true);
  });

  it("allows a manual two-wicket cap for a five-player lineup", () => {
    const rules = customRules({
      maxWicketsMode: "manual",
      maxWickets: 2,
      homeMaxWickets: 2,
      awayMaxWickets: 2,
    });
    expect(validateRulesForLineups(rules, 5, 5).valid).toBe(true);
  });

  it("rejects a one-player lineup with a field-specific message", () => {
    const check = validateRulesForLineups(customRules({ maxWickets: 1 }), 1, 3);
    expect(check.valid).toBe(false);
    expect(check.errors).toContain("Team A needs at least 2 players.");
  });

  it("rejects zero overs with a field-specific message", () => {
    const check = validateRulesForLineups(
      customRules({ oversPerInnings: 0 }),
      3,
      3,
    );
    expect(check.valid).toBe(false);
    expect(check.errors).toContain(
      "Overs per innings must be a positive whole number, or unlimited.",
    );
  });

  it("recalculates the wicket cap when the player count changes", () => {
    let rules = customRules({ maxWickets: maxWicketsForLineup(3) });
    expect(rules.maxWickets).toBe(2);
    rules = customRules({ maxWickets: maxWicketsForLineup(7) });
    expect(rules.maxWickets).toBe(6);
    rules = customRules({ maxWickets: maxWicketsForLineup(11) });
    expect(rules.maxWickets).toBe(10);
  });

  it("ignores stale side caps when the mode returns to auto", () => {
    const rules = customRules({
      maxWicketsMode: "auto",
      maxWickets: 4,
      homeMaxWickets: 1,
      awayMaxWickets: 1,
    });
    expect(effectiveMaxWickets(rules, "home", 5)).toBe(4);
    expect(effectiveMaxWickets(rules, "away", 5)).toBe(4);
  });

  it("honours a manual side cap over the match cap", () => {
    const rules = customRules({
      maxWicketsMode: "manual",
      maxWickets: 4,
      homeMaxWickets: 2,
      awayMaxWickets: 3,
    });
    expect(effectiveMaxWickets(rules, "home", 5)).toBe(2);
    expect(effectiveMaxWickets(rules, "away", 5)).toBe(3);
  });

  it("honours an explicit innings order", () => {
    const rules = customRules({
      totalInnings: 4,
      inningsPerTeam: 2,
      inningsOrder: ["home", "away", "away", "home"],
    });
    const match = {
      homeTeamId: "home-team",
      awayTeamId: "away-team",
      followOnEnforced: false,
    };
    const first = [
      summary(1, "home-team", "away-team", 120, 2, true),
    ];
    expect(nextInningsSetup(match, first, rules).battingTeamId).toBe("away-team");

    const second = [
      ...first,
      summary(2, "away-team", "home-team", 90, 2, true),
    ];
    expect(nextInningsSetup(match, second, rules).battingTeamId).toBe("away-team");

    const third = [
      ...second,
      summary(3, "away-team", "home-team", 60, 2, true),
    ];
    expect(nextInningsSetup(match, third, rules).battingTeamId).toBe("home-team");
  });

  it("uses the saved custom rules after a completed match is reloaded", () => {
    const rules = customRules({ maxWickets: 2 });
    const batting = ["a1", "a2", "a3"];
    const bowling = ["b1", "b2", "b3"];

    const firstDeliveries = [
      ball(1, "a1", "a2", "b1", 4),
      ball(2, "a1", "a2", "b1", 0, { type: "bowled", dismissedPlayerId: "a1" }),
      ball(3, "a2", "a3", "b1", 0, { type: "bowled", dismissedPlayerId: "a2" }),
    ];
    const first = computeInnings({
      rules,
      battingPlayerIds: batting,
      bowlingPlayerIds: bowling,
      deliveries: firstDeliveries,
    });
    expect(first.runs).toBe(4);
    expect(first.wickets).toBe(2);
    expect(first.isComplete).toBe(true);
    expect(first.completionReason).toBe("all_out");

    const second = computeInnings({
      rules,
      battingPlayerIds: bowling,
      bowlingPlayerIds: batting,
      deliveries: [ball(1, "b1", "b2", "a1", 6)],
      target: 5,
    });
    expect(second.runs).toBe(6);
    expect(second.isComplete).toBe(true);
    expect(second.completionReason).toBe("target_reached");

    const innings = [
      summary(1, "home-team", "away-team", first.runs, first.wickets, first.isComplete),
      summary(2, "away-team", "home-team", second.runs, second.wickets, second.isComplete),
    ];
    const teams = [
      { id: "home-team", name: "Team A", shortName: "A" },
      { id: "away-team", name: "Team B", shortName: "B" },
    ];
    const original = evaluateMatchResult({
      rules,
      innings,
      teams,
      homeTeamId: "home-team",
    });
    expect(original.type).toBe("win");
    expect(original.winnerTeamId).toBe("away-team");

    // Reload exactly what the database stores: JSON rules and delivery rows.
    const savedRules = JSON.parse(JSON.stringify(rules)) as CricketRules;
    const savedDeliveries = JSON.parse(
      JSON.stringify(firstDeliveries),
    ) as EngineDelivery[];
    const reloaded = computeInnings({
      rules: savedRules,
      battingPlayerIds: batting,
      bowlingPlayerIds: bowling,
      deliveries: savedDeliveries,
    });
    expect(reloaded.runs).toBe(first.runs);
    expect(reloaded.wickets).toBe(first.wickets);
    expect(reloaded.isComplete).toBe(first.isComplete);
    expect(reloaded.battersAvailable).toBe(first.battersAvailable);

    const reloadedResult = evaluateMatchResult({
      rules: savedRules,
      innings,
      teams,
      homeTeamId: "home-team",
    });
    expect(reloadedResult).toEqual(original);
  });

  it("keeps standard presets unchanged", () => {
    expect(presetFor("T20").totalInnings).toBe(2);
    expect(presetFor("T20").ballsPerOver).toBe(6);
    expect(presetFor("TEST").totalInnings).toBe(4);
    expect(presetFor("TEST").followOnEnabled).toBe(true);
    expect(presetFor("CUSTOM").maxWicketsMode).toBe("auto");
  });
});
