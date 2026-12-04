import { describe, expect, it } from "vitest";
import {
  computeInnings,
  deliveryTotal,
  evaluateMatchResult,
  followOnEligibility,
  nextInningsSetup,
  presetFor,
  runsRunForStrike,
  validateDelivery,
  validateRules,
  type EngineDelivery,
  type InningsInput,
  type MatchInningsSummary,
  type WicketType,
} from "@/cricket-engine";

const batters = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9", "p10", "p11"];
const bowlers = ["b1", "b2", "b3", "b4", "b5", "b6"];

function ball(
  sequence: number,
  overrides: Partial<EngineDelivery> = {},
): EngineDelivery {
  return {
    sequence,
    strikerId: "p1",
    nonStrikerId: "p2",
    bowlerId: "b1",
    batterRuns: 0,
    wideRuns: 0,
    noBallRuns: 0,
    byeRuns: 0,
    legByeRuns: 0,
    penaltyRuns: 0,
    ...overrides,
  };
}

function compute(
  deliveries: EngineDelivery[],
  overrides: Partial<InningsInput> = {},
) {
  return computeInnings({
    rules: presetFor("T20"),
    battingPlayerIds: batters,
    bowlingPlayerIds: bowlers,
    deliveries,
    ...overrides,
  });
}

function wicket(
  sequence: number,
  type: WicketType,
  extra: Partial<EngineDelivery> = {},
): EngineDelivery {
  return ball(sequence, {
    wicket: {
      type,
      dismissedPlayerId: extra.strikerId ?? "p1",
      incomingBatterId: "p3",
      fielderId: ["caught", "stumped"].includes(type) ? "b2" : null,
    },
    ...extra,
  });
}

describe("delivery arithmetic", () => {
  it("completes a normal six-ball over", () => {
    const result = compute(Array.from({ length: 6 }, (_, i) => ball(i + 1)));
    expect(result.legalBalls).toBe(6);
    expect(result.oversText).toBe("1.0");
    expect(result.overSummaries).toHaveLength(1);
    expect(result.needsNewBowler).toBe(true);
  });

  it("does not count a wide as a legal delivery", () => {
    const deliveries = [ball(1, { wideRuns: 1 }), ...Array.from({ length: 6 }, (_, i) => ball(i + 2))];
    const result = compute(deliveries);
    expect(result.legalBalls).toBe(6);
    expect(result.runs).toBe(1);
    expect(result.extras.wides).toBe(1);
    expect(result.overSummaries[0]?.deliveryCount).toBe(7);
    expect(result.needsNewBowler).toBe(true);
  });

  it("does not count a no-ball as a legal delivery", () => {
    const deliveries = [ball(1, { noBallRuns: 1 }), ...Array.from({ length: 6 }, (_, i) => ball(i + 2))];
    const result = compute(deliveries);
    expect(result.legalBalls).toBe(6);
    expect(result.runs).toBe(1);
    expect(result.extras.noBalls).toBe(1);
    expect(result.overSummaries[0]?.deliveryCount).toBe(7);
  });

  it("handles multiple wides in one over", () => {
    const deliveries = [
      ball(1, { wideRuns: 1 }),
      ball(2, { wideRuns: 3 }),
      ball(3, { wideRuns: 1 }),
      ...Array.from({ length: 6 }, (_, i) => ball(i + 4)),
    ];
    const result = compute(deliveries);
    expect(result.legalBalls).toBe(6);
    expect(result.runs).toBe(5);
    expect(result.overSummaries[0]?.deliveryCount).toBe(9);
    expect(result.overSummaries[0]?.isMaiden).toBe(false);
  });

  it("adds batter runs to a no-ball", () => {
    const result = compute([ball(1, { noBallRuns: 1, batterRuns: 4, boundaryRuns: 4 })]);
    expect(result.runs).toBe(5);
    expect(result.extras.noBalls).toBe(1);
    expect(result.batting.find((b) => b.playerId === "p1")?.runs).toBe(4);
    expect(result.batting.find((b) => b.playerId === "p1")?.balls).toBe(1);
    expect(result.bowling.find((b) => b.playerId === "b1")?.runs).toBe(5);
  });

  it("calculates byes and leg byes without charging the bowler", () => {
    const result = compute([
      ball(1, { byeRuns: 2 }),
      ball(2, { legByeRuns: 3 }),
    ]);
    expect(result.runs).toBe(5);
    expect(result.extras.byes).toBe(2);
    expect(result.extras.legByes).toBe(3);
    expect(result.batting.find((b) => b.playerId === "p1")?.runs).toBe(0);
    expect(result.bowling.find((b) => b.playerId === "b1")?.runs).toBe(0);
  });

  it("includes penalty runs in the total without changing strike", () => {
    const result = compute([ball(1, { penaltyRuns: 5 })]);
    expect(result.runs).toBe(5);
    expect(result.extras.penalties).toBe(5);
    expect(result.strikerId).toBe("p1");
  });

  it("rejects wide + no-ball and byes off a wide", () => {
    const rules = presetFor("T20");
    const base = {
      strikerId: "p1",
      nonStrikerId: "p2",
      bowlerId: "b1",
      batterRuns: 0,
      boundaryRuns: 0,
      wideRuns: 1,
      noBallRuns: 1,
      byeRuns: 0,
      legByeRuns: 0,
      penaltyRuns: 0,
    };
    const context = {
      rules,
      battingPlayerIds: batters,
      bowlingPlayerIds: bowlers,
      freeHit: false,
      legalBallsBefore: 0,
      lastOverBowlerId: null,
    };
    expect(validateDelivery(base, context).valid).toBe(false);
    expect(validateDelivery({ ...base, noBallRuns: 0, byeRuns: 2 }, context).valid).toBe(false);
  });
});

describe("strike rotation", () => {
  it("rotates strike after an odd number of runs", () => {
    const result = compute([ball(1, { batterRuns: 1 })]);
    expect(result.strikerId).toBe("p2");
    expect(result.nonStrikerId).toBe("p1");
  });

  it("does not rotate on an even number of runs", () => {
    const result = compute([ball(1, { batterRuns: 2 })]);
    expect(result.strikerId).toBe("p1");
  });

  it("rotates after a single on the last ball of an over (double change)", () => {
    const deliveries = [
      ...Array.from({ length: 5 }, (_, i) => ball(i + 1)),
      ball(6, { batterRuns: 1 }),
    ];
    const result = compute(deliveries);
    expect(result.strikerId).toBe("p1");
    expect(result.nonStrikerId).toBe("p2");
  });

  it("rotates ends after a wicket on the last ball of an over", () => {
    const deliveries = [
      ...Array.from({ length: 5 }, (_, i) => ball(i + 1)),
      wicket(6, "bowled"),
    ];
    const result = compute(deliveries);
    expect(result.strikerId).toBe("p2");
    expect(result.nonStrikerId).toBe("p3");
  });

  it("does not rotate for the wide penalty itself but does for extra runs run", () => {
    expect(runsRunForStrike({ batterRuns: 0, wideRuns: 1, noBallRuns: 0, byeRuns: 0, legByeRuns: 0, penaltyRuns: 0 }, 1)).toBe(0);
    expect(runsRunForStrike({ batterRuns: 0, wideRuns: 2, noBallRuns: 0, byeRuns: 0, legByeRuns: 0, penaltyRuns: 0 }, 1)).toBe(1);
    expect(runsRunForStrike({ batterRuns: 0, wideRuns: 3, noBallRuns: 0, byeRuns: 0, legByeRuns: 0, penaltyRuns: 0 }, 1)).toBe(2);
  });

  it("rotates strike after a no-ball with an odd batter run", () => {
    const result = compute([ball(1, { noBallRuns: 1, batterRuns: 1 })]);
    expect(result.strikerId).toBe("p2");
  });
});

describe("batting and bowling figures", () => {
  it("counts boundaries separately from custom fours", () => {
    const result = compute([
      ball(1, { batterRuns: 4, boundaryRuns: 4 }),
      ball(2, { batterRuns: 4, boundaryRuns: 0 }),
      ball(3, { batterRuns: 6, boundaryRuns: 6 }),
    ]);
    const p1 = result.batting.find((b) => b.playerId === "p1");
    expect(p1?.runs).toBe(14);
    expect(p1?.fours).toBe(1);
    expect(p1?.sixes).toBe(1);
    expect(p1?.strikeRate).toBe(466.67);
  });

  it("calculates bowler economy, wides and no-balls", () => {
    const result = compute([
      ball(1, { batterRuns: 4, boundaryRuns: 4 }),
      ball(2),
      ball(3, { batterRuns: 1 }),
      ball(4, { wideRuns: 1 }),
      ball(5),
      ball(6),
      ball(7, { batterRuns: 2 }),
    ]);
    const b1 = result.bowling.find((b) => b.playerId === "b1");
    expect(b1?.runs).toBe(8);
    expect(b1?.legalBalls).toBe(6);
    expect(b1?.economy).toBe(8);
    expect(b1?.wides).toBe(1);
    expect(b1?.oversText).toBe("1.0");
  });

  it("awards a maiden for a six-ball over with no runs off the bowler", () => {
    const result = compute(Array.from({ length: 6 }, (_, i) => ball(i + 1)));
    expect(result.overSummaries[0]?.isMaiden).toBe(true);
    expect(result.bowling.find((b) => b.playerId === "b1")?.maidens).toBe(1);
  });

  it("still awards a maiden when only byes were scored", () => {
    const deliveries = [
      ...Array.from({ length: 5 }, (_, i) => ball(i + 1)),
      ball(6, { byeRuns: 2 }),
    ];
    const result = compute(deliveries);
    expect(result.overSummaries[0]?.isMaiden).toBe(true);
    expect(result.bowling.find((b) => b.playerId === "b1")?.runs).toBe(0);
  });
});

describe("dismissals", () => {
  it("credits a bowled dismissal to the bowler and records fall of wicket", () => {
    const result = compute([wicket(1, "bowled")]);
    expect(result.wickets).toBe(1);
    expect(result.fallOfWickets[0]?.runs).toBe(0);
    expect(result.fallOfWickets[0]?.batterId).toBe("p1");
    expect(result.bowling.find((b) => b.playerId === "b1")?.wickets).toBe(1);
    expect(result.batting.find((b) => b.playerId === "p1")?.status).toBe("out");
    expect(result.strikerId).toBe("p3");
  });

  it("credits a caught dismissal and records the fielder", () => {
    const result = compute([wicket(1, "caught")]);
    expect(result.bowling.find((b) => b.playerId === "b1")?.wickets).toBe(1);
    expect(result.batting.find((b) => b.playerId === "p1")?.dismissal?.fielderId).toBe("b2");
  });

  it("does not credit a run out to the bowler", () => {
    const delivery = wicket(1, "run_out", {
      strikerId: "p1",
      nonStrikerId: "p2",
    });
    delivery.wicket = {
      type: "run_out",
      dismissedPlayerId: "p2",
      incomingBatterId: "p3",
      fielderId: "b3",
    };
    const result = compute([delivery]);
    expect(result.wickets).toBe(1);
    expect(result.bowling.find((b) => b.playerId === "b1")?.wickets).toBe(0);
    expect(result.strikerId).toBe("p1");
    expect(result.nonStrikerId).toBe("p3");
  });

  it("credits a stumped dismissal to the bowler", () => {
    const result = compute([wicket(1, "stumped")]);
    expect(result.bowling.find((b) => b.playerId === "b1")?.wickets).toBe(1);
  });

  it("rejects a catch from a no-ball but allows a run out", () => {
    const rules = presetFor("T20");
    const context = {
      rules,
      battingPlayerIds: batters,
      bowlingPlayerIds: bowlers,
      freeHit: false,
      legalBallsBefore: 0,
      lastOverBowlerId: null,
    };
    const base = {
      strikerId: "p1",
      nonStrikerId: "p2",
      bowlerId: "b1",
      batterRuns: 0,
      boundaryRuns: 0,
      wideRuns: 0,
      noBallRuns: 1,
      byeRuns: 0,
      legByeRuns: 0,
      penaltyRuns: 0,
      wicket: {
        type: "caught" as WicketType,
        dismissedPlayerId: "p1",
        fielderId: "b2",
        incomingBatterId: "p3",
      },
    };
    expect(validateDelivery(base, context).valid).toBe(false);
    expect(
      validateDelivery(
        { ...base, wicket: { ...base.wicket, type: "run_out" } },
        context,
      ).valid,
    ).toBe(true);
  });

  it("rejects a catch on a free hit", () => {
    const context = {
      rules: presetFor("T20"),
      battingPlayerIds: batters,
      bowlingPlayerIds: bowlers,
      freeHit: true,
      legalBallsBefore: 10,
      lastOverBowlerId: "b1",
    };
    const result = validateDelivery(
      {
        strikerId: "p1",
        nonStrikerId: "p2",
        bowlerId: "b2",
        batterRuns: 0,
        boundaryRuns: 0,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        penaltyRuns: 0,
        wicket: {
          type: "caught",
          dismissedPlayerId: "p1",
          fielderId: "b3",
          incomingBatterId: "p3",
        },
      },
      context,
    );
    expect(result.valid).toBe(false);
  });

  it("treats retired hurt as a non-wicket and separate from out batters", () => {
    const result = compute([wicket(1, "retired_hurt")]);
    expect(result.wickets).toBe(0);
    expect(result.fallOfWickets).toHaveLength(0);
    expect(result.batting.find((b) => b.playerId === "p1")?.status).toBe("retired_hurt");
    expect(result.batting.find((b) => b.playerId === "p1")?.isNotOut).toBe(true);
  });

  it("counts a retired out as a wicket but not a bowler wicket", () => {
    const result = compute([wicket(1, "retired_out")]);
    expect(result.wickets).toBe(1);
    expect(result.bowling.find((b) => b.playerId === "b1")?.wickets).toBe(0);
  });
});

describe("free hits and over changes", () => {
  it("sets a free hit after a no-ball and clears it after a legal ball", () => {
    const afterNoBall = compute([ball(1, { noBallRuns: 1 })]);
    expect(afterNoBall.freeHit).toBe(true);
    const afterFreeHit = compute([
      ball(1, { noBallRuns: 1 }),
      ball(2, { isFreeHit: true }),
    ]);
    expect(afterFreeHit.freeHit).toBe(false);
  });

  it("keeps the free hit after a wide on the free hit", () => {
    const result = compute([
      ball(1, { noBallRuns: 1 }),
      ball(2, { wideRuns: 1, isFreeHit: true }),
    ]);
    expect(result.freeHit).toBe(true);
  });

  it("rejects consecutive overs by the same bowler", () => {
    const result = validateDelivery(
      {
        strikerId: "p1",
        nonStrikerId: "p2",
        bowlerId: "b1",
        batterRuns: 0,
        boundaryRuns: 0,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        penaltyRuns: 0,
      },
      {
        rules: presetFor("T20"),
        battingPlayerIds: batters,
        bowlingPlayerIds: bowlers,
        freeHit: false,
        legalBallsBefore: 6,
        lastOverBowlerId: "b1",
      },
    );
    expect(result.valid).toBe(false);
  });

  it("rejects a bowler over their over quota", () => {
    const result = validateDelivery(
      {
        strikerId: "p1",
        nonStrikerId: "p2",
        bowlerId: "b1",
        batterRuns: 0,
        boundaryRuns: 0,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        penaltyRuns: 0,
      },
      {
        rules: presetFor("T20"),
        battingPlayerIds: batters,
        bowlingPlayerIds: bowlers,
        freeHit: false,
        legalBallsBefore: 24,
        lastOverBowlerId: "b2",
        bowlingStats: [{ playerId: "b1", legalBalls: 24, wickets: 1 }],
      },
    );
    expect(result.valid).toBe(false);
  });
});

describe("innings completion", () => {
  it("completes an innings when all out", () => {
    const deliveries: EngineDelivery[] = [];
    let striker = "p1";
    const nonStriker = "p2";
    for (let i = 0; i < 10; i += 1) {
      const incoming = i === 9 ? null : `p${i + 3}`;
      deliveries.push(
        ball(i + 1, {
          strikerId: striker,
          nonStrikerId: nonStriker,
          wicket: {
            type: "bowled",
            dismissedPlayerId: striker,
            incomingBatterId: incoming,
          },
        }),
      );
      if (i < 9) {
        striker = incoming as string;
      }
    }
    const result = compute(deliveries);
    expect(result.wickets).toBe(10);
    expect(result.isComplete).toBe(true);
    expect(result.completionReason).toBe("all_out");
  });

  it("completes a limited-overs innings at the over limit", () => {
    const deliveries = Array.from({ length: 120 }, (_, i) =>
      ball(i + 1, { strikerId: i % 2 === 0 ? "p1" : "p2", nonStrikerId: i % 2 === 0 ? "p2" : "p1", bowlerId: i < 60 ? "b1" : "b2" }),
    );
    const result = compute(deliveries);
    expect(result.legalBalls).toBe(120);
    expect(result.isComplete).toBe(true);
    expect(result.completionReason).toBe("overs_completed");
  });

  it("completes a chase when the target is reached", () => {
    const result = compute(
      [ball(1, { batterRuns: 6, boundaryRuns: 6 }), ball(2, { batterRuns: 6, boundaryRuns: 6 })],
      { target: 12 },
    );
    expect(result.isComplete).toBe(true);
    expect(result.completionReason).toBe("target_reached");
  });

  it("records a declaration", () => {
    const result = compute([ball(1, { batterRuns: 2 })], { isDeclared: true });
    expect(result.isComplete).toBe(true);
    expect(result.completionReason).toBe("declaration");
  });

  it("recomputes every stat after a delivery correction", () => {
    const original = compute([ball(1, { batterRuns: 1 })]);
    const corrected = compute([ball(1, { batterRuns: 4, boundaryRuns: 4 })]);
    expect(original.runs).toBe(1);
    expect(corrected.runs).toBe(4);
    expect(corrected.batting.find((b) => b.playerId === "p1")?.runs).toBe(4);
    expect(corrected.batting.find((b) => b.playerId === "p1")?.fours).toBe(1);
    expect(corrected.bowling.find((b) => b.playerId === "b1")?.runs).toBe(4);
    expect(corrected.strikerId).toBe("p1");
  });

  it("ignores voided deliveries when recomputing", () => {
    const result = compute([
      ball(1, { batterRuns: 4, boundaryRuns: 4 }),
      ball(2, { batterRuns: 4, boundaryRuns: 4, isVoided: true }),
    ]);
    expect(result.runs).toBe(4);
    expect(result.legalBalls).toBe(1);
  });
});

describe("match configuration", () => {
  it("validates format presets", () => {
    expect(validateRules(presetFor("T20")).valid).toBe(true);
    expect(validateRules(presetFor("TEST")).valid).toBe(true);
    expect(validateRules(presetFor("ODI")).valid).toBe(true);
  });

  it("rejects invalid innings and overs configurations", () => {
    const rules = { ...presetFor("CUSTOM"), totalInnings: 3, oversPerInnings: 0, maxWickets: 12 };
    const result = validateRules(rules);
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(2);
  });

  it("rejects invalid player selections", () => {
    const context = {
      rules: presetFor("T20"),
      battingPlayerIds: batters,
      bowlingPlayerIds: bowlers,
      freeHit: false,
      legalBallsBefore: 0,
      lastOverBowlerId: null,
    };
    const result = validateDelivery(
      {
        strikerId: "p1",
        nonStrikerId: "p1",
        bowlerId: "p1",
        batterRuns: 0,
        boundaryRuns: 0,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        penaltyRuns: 0,
      },
      context,
    );
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(1);
  });

  it("computes the delivery total from all run types", () => {
    expect(
      deliveryTotal({
        batterRuns: 4,
        wideRuns: 0,
        noBallRuns: 1,
        byeRuns: 2,
        legByeRuns: 1,
        penaltyRuns: 5,
      }),
    ).toBe(13);
  });
});

describe("match results", () => {
  const teams = [
    { id: "home", name: "Home XI", shortName: "HOM" },
    { id: "away", name: "Away XI", shortName: "AWY" },
  ];

  function summary(overrides: Partial<MatchInningsSummary> & Pick<MatchInningsSummary, "inningsNumber" | "battingTeamId" | "bowlingTeamId" | "runs">): MatchInningsSummary {
    return {
      wickets: 10,
      legalBalls: 120,
      isComplete: true,
      completionReason: "all_out",
      target: null,
      isDeclared: false,
      isForfeited: false,
      ...overrides,
    };
  }

  it("awards a limited-overs win by runs", () => {
    const result = evaluateMatchResult({
      rules: presetFor("T20"),
      teams,
      innings: [
        summary({ inningsNumber: 1, battingTeamId: "home", bowlingTeamId: "away", runs: 160, wickets: 6 }),
        summary({ inningsNumber: 2, battingTeamId: "away", bowlingTeamId: "home", runs: 140, target: 161, completionReason: "all_out" }),
      ],
    });
    expect(result.type).toBe("win");
    expect(result.winnerTeamId).toBe("home");
    expect(result.text).toContain("20 runs");
  });

  it("awards a limited-overs win by wickets", () => {
    const result = evaluateMatchResult({
      rules: presetFor("T20"),
      teams,
      innings: [
        summary({ inningsNumber: 1, battingTeamId: "home", bowlingTeamId: "away", runs: 150, wickets: 8 }),
        summary({ inningsNumber: 2, battingTeamId: "away", bowlingTeamId: "home", runs: 151, wickets: 4, target: 151, completionReason: "target_reached" }),
      ],
    });
    expect(result.type).toBe("win");
    expect(result.winnerTeamId).toBe("away");
    expect(result.text).toContain("6 wickets");
  });

  it("caps the wickets margin for a short lineup", () => {
    const result = evaluateMatchResult({
      rules: { ...presetFor("T20"), maxWickets: 6 },
      teams,
      innings: [
        summary({ inningsNumber: 1, battingTeamId: "home", bowlingTeamId: "away", runs: 90, wickets: 6 }),
        summary({
          inningsNumber: 2,
          battingTeamId: "away",
          bowlingTeamId: "home",
          runs: 91,
          wickets: 4,
          target: 91,
          completionReason: "target_reached",
          battersAvailable: 5,
        }),
      ],
    });
    expect(result.type).toBe("win");
    expect(result.winnerTeamId).toBe("away");
    expect(result.marginWickets).toBe(0);
    expect(result.text).toBe("Away XI won");
  });

  it("declares a tie when scores are level", () => {
    const result = evaluateMatchResult({
      rules: presetFor("T20"),
      teams,
      innings: [
        summary({ inningsNumber: 1, battingTeamId: "home", bowlingTeamId: "away", runs: 150, wickets: 8 }),
        summary({ inningsNumber: 2, battingTeamId: "away", bowlingTeamId: "home", runs: 150, wickets: 9, target: 151 }),
      ],
    });
    expect(result.type).toBe("tie");
  });

  it("computes a four-innings Test win by runs", () => {
    const rules = presetFor("TEST");
    const result = evaluateMatchResult({
      rules,
      teams,
      innings: [
        summary({ inningsNumber: 1, battingTeamId: "home", bowlingTeamId: "away", runs: 300, legalBalls: 300 }),
        summary({ inningsNumber: 2, battingTeamId: "away", bowlingTeamId: "home", runs: 250 }),
        summary({ inningsNumber: 3, battingTeamId: "home", bowlingTeamId: "away", runs: 200, isDeclared: true, completionReason: "declaration" }),
        summary({ inningsNumber: 4, battingTeamId: "away", bowlingTeamId: "home", runs: 200, target: 251 }),
      ],
    });
    expect(result.type).toBe("win");
    expect(result.winnerTeamId).toBe("home");
    expect(result.marginRuns).toBe(50);
  });

  it("computes an innings victory", () => {
    const rules = presetFor("TEST");
    const result = evaluateMatchResult({
      rules,
      teams,
      innings: [
        summary({ inningsNumber: 1, battingTeamId: "home", bowlingTeamId: "away", runs: 500 }),
        summary({ inningsNumber: 2, battingTeamId: "away", bowlingTeamId: "home", runs: 200 }),
        summary({ inningsNumber: 3, battingTeamId: "away", bowlingTeamId: "home", runs: 150 }),
      ],
    });
    expect(result.type).toBe("win");
    expect(result.winnerTeamId).toBe("home");
    expect(result.isInningsVictory).toBe(true);
    expect(result.marginRuns).toBe(150);
  });

  it("leaves an unfinished Test as pending", () => {
    const rules = presetFor("TEST");
    const result = evaluateMatchResult({
      rules,
      teams,
      innings: [
        summary({ inningsNumber: 1, battingTeamId: "home", bowlingTeamId: "away", runs: 300 }),
        summary({ inningsNumber: 2, battingTeamId: "away", bowlingTeamId: "home", runs: 280 }),
        summary({ inningsNumber: 3, battingTeamId: "home", bowlingTeamId: "away", runs: 100, isDeclared: true }),
      ],
    });
    expect(result.type).toBe("none");
  });

  it("supports a manual draw", () => {
    const result = evaluateMatchResult({
      rules: presetFor("TEST"),
      teams,
      innings: [],
      manualResult: { type: "draw" },
    });
    expect(result.type).toBe("draw");
    expect(result.text).toBe("Match drawn");
  });

  it("detects follow-on eligibility and applies the configured threshold", () => {
    const rules = presetFor("TEST");
    const eligibility = followOnEligibility(
      [
        summary({ inningsNumber: 1, battingTeamId: "home", bowlingTeamId: "away", runs: 450 }),
        summary({ inningsNumber: 2, battingTeamId: "away", bowlingTeamId: "home", runs: 200 }),
      ],
      rules,
    );
    expect(eligibility.eligible).toBe(true);
    expect(eligibility.lead).toBe(250);
  });

  it("does not offer a follow-on below the threshold", () => {
    const eligibility = followOnEligibility(
      [
        summary({ inningsNumber: 1, battingTeamId: "home", bowlingTeamId: "away", runs: 300 }),
        summary({ inningsNumber: 2, battingTeamId: "away", bowlingTeamId: "home", runs: 150 }),
      ],
      presetFor("TEST"),
    );
    expect(eligibility.eligible).toBe(false);
  });

  it("sets up the fourth-innings target after a follow-on", () => {
    const rules = presetFor("TEST");
    const setup = nextInningsSetup(
      { homeTeamId: "home", awayTeamId: "away", followOnEnforced: true },
      [
        summary({ inningsNumber: 1, battingTeamId: "home", bowlingTeamId: "away", runs: 400 }),
        summary({ inningsNumber: 2, battingTeamId: "away", bowlingTeamId: "home", runs: 150 }),
        summary({ inningsNumber: 3, battingTeamId: "away", bowlingTeamId: "home", runs: 300 }),
      ],
      rules,
    );
    expect(setup.inningsNumber).toBe(4);
    expect(setup.battingTeamId).toBe("home");
    expect(setup.bowlingTeamId).toBe("away");
    expect(setup.target).toBe(51);
  });
});
