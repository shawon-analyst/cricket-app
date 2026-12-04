import { describe, expect, it } from "vitest";
import {
  maxWicketsForLineup,
  presetFor,
  validateRules,
} from "@/cricket-engine";
import {
  computeCareerStats,
  type DeliveryStatRow,
} from "@/services/player-stats";

function delivery(overrides: Partial<DeliveryStatRow> = {}): DeliveryStatRow {
  return {
    matchId: "match-1",
    inningsId: "innings-1",
    sequence: 1,
    strikerId: "bat-1",
    nonStrikerId: "bat-2",
    bowlerId: "bowl-1",
    batterRuns: 0,
    boundaryRuns: 0,
    wideRuns: 0,
    noBallRuns: 0,
    isLegal: true,
    isVoided: false,
    wicketType: null,
    dismissedPlayerId: null,
    fielderId: null,
    ...overrides,
  };
}

describe("automatic wicket limits", () => {
  it.each([
    [2, 1],
    [5, 4],
    [7, 6],
    [8, 7],
    [9, 8],
    [11, 10],
    [15, 11],
    [1, 1],
  ])("gives a %i-player lineup %i wickets", (players, wickets) => {
    expect(maxWicketsForLineup(players)).toBe(wickets);
  });

  it("produces rules that pass validation for every supported lineup size", () => {
    for (let players = 2; players <= 11; players += 1) {
      const rules = {
        ...presetFor("CUSTOM"),
        maxWickets: maxWicketsForLineup(players),
      };
      expect(validateRules(rules).valid).toBe(true);
    }
  });
});

describe("career statistics", () => {
  it("returns an empty map when no deliveries exist", () => {
    expect(computeCareerStats([]).size).toBe(0);
  });

  it("derives batting and bowling figures from a boundary", () => {
    const stats = computeCareerStats([
      delivery({ batterRuns: 4, boundaryRuns: 4 }),
    ]);
    const batter = stats.get("bat-1");
    expect(batter?.batting.runs).toBe(4);
    expect(batter?.batting.balls).toBe(1);
    expect(batter?.batting.fours).toBe(1);
    expect(batter?.matches).toBe(1);

    const bowler = stats.get("bowl-1");
    expect(bowler?.bowling.runs).toBe(4);
    expect(bowler?.bowling.legalBalls).toBe(1);
    expect(bowler?.bowling.wickets).toBe(0);
  });

  it("ignores voided deliveries entirely", () => {
    const stats = computeCareerStats([
      delivery({ batterRuns: 6, boundaryRuns: 6, isVoided: true }),
    ]);
    expect(stats.size).toBe(0);
  });

  it("does not count a wide as a legal ball", () => {
    const stats = computeCareerStats([
      delivery({ wideRuns: 1, isLegal: false }),
    ]);
    expect(stats.get("bat-1")?.batting.balls).toBe(0);
    expect(stats.get("bowl-1")?.bowling.legalBalls).toBe(0);
    expect(stats.get("bowl-1")?.bowling.runs).toBe(1);
  });

  it("credits a bowled dismissal to the bowler", () => {
    const stats = computeCareerStats([
      delivery({
        wicketType: "bowled",
        dismissedPlayerId: "bat-1",
        isLegal: true,
      }),
    ]);
    expect(stats.get("bowl-1")?.bowling.wickets).toBe(1);
    expect(stats.get("bat-1")?.batting.dismissals).toBe(1);
    expect(stats.get("bat-1")?.batting.notOuts).toBe(0);
  });

  it("does not credit a retired hurt as a bowler wicket or a dismissal", () => {
    const stats = computeCareerStats([
      delivery({
        wicketType: "retired_hurt",
        dismissedPlayerId: "bat-1",
        isLegal: false,
      }),
    ]);
    expect(stats.get("bowl-1")?.bowling.wickets).toBe(0);
    expect(stats.get("bat-1")?.batting.dismissals).toBe(0);
  });
});
