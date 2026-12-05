import { describe, expect, it } from "vitest";
import {
  computeInnings,
  presetFor,
  type CricketRules,
  type EngineDelivery,
  type InningsInput,
} from "@/cricket-engine";

const batters = [
  "p1",
  "p2",
  "p3",
  "p4",
  "p5",
  "p6",
  "p7",
  "p8",
  "p9",
  "p10",
  "p11",
];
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

/** `count` legal dot balls for one bowler, numbered from `from`. */
function dots(count: number, bowlerId: string, from = 1): EngineDelivery[] {
  return Array.from({ length: count }, (_, i) =>
    ball(from + i, { bowlerId }),
  );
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

function rules(overrides: Partial<CricketRules>): CricketRules {
  return { ...presetFor("T20"), ...overrides };
}

describe("over state machine - before the first ball", () => {
  it("waits for the opening bowler when none is persisted", () => {
    const result = compute([]);
    expect(result.phase).toBe("READY");
    expect(result.overComplete).toBe(false);
    expect(result.awaitingNextBowler).toBe(true);
    expect(result.bowlerId).toBeNull();
    expect(result.nextOverNumber).toBe(1);
    expect(result.lastOverBowlerId).toBeNull();
  });

  it("is READY with the persisted opening bowler", () => {
    const result = compute([], { bowlerId: "b1" });
    expect(result.phase).toBe("READY");
    expect(result.awaitingNextBowler).toBe(false);
    expect(result.bowlerId).toBe("b1");
    expect(result.nextOverNumber).toBe(1);
  });
});

describe("over state machine - completing an over", () => {
  it("marks the over complete after six legal balls and waits for a bowler", () => {
    const result = compute(dots(6, "b1"));
    expect(result.legalBalls).toBe(6);
    expect(result.overComplete).toBe(true);
    expect(result.awaitingNextBowler).toBe(true);
    expect(result.needsNewBowler).toBe(true);
    expect(result.bowlerId).toBeNull();
    expect(result.lastOverBowlerId).toBe("b1");
    expect(result.nextOverNumber).toBe(2);
    expect(result.phase).toBe("AWAITING_NEXT_BOWLER");
  });

  it("unlocks scoring once a valid next bowler is persisted", () => {
    const result = compute(dots(6, "b1"), { bowlerId: "b2" });
    expect(result.overComplete).toBe(true);
    expect(result.awaitingNextBowler).toBe(false);
    expect(result.needsNewBowler).toBe(false);
    expect(result.bowlerId).toBe("b2");
    expect(result.lastOverBowlerId).toBe("b1");
    expect(result.phase).toBe("OVER_COMPLETE");
  });

  it("does not count wides towards the legal ball count", () => {
    const deliveries = [
      ...dots(5, "b1"),
      ball(6, { bowlerId: "b1", wideRuns: 1 }),
    ];
    const result = compute(deliveries);
    expect(result.legalBalls).toBe(5);
    expect(result.overComplete).toBe(false);
    expect(result.awaitingNextBowler).toBe(false);
    expect(result.bowlerId).toBe("b1");
    expect(result.phase).toBe("IN_PROGRESS");
  });

  it("does not count no-balls towards the legal ball count", () => {
    const deliveries = [
      ...dots(5, "b1"),
      ball(6, { bowlerId: "b1", noBallRuns: 1 }),
    ];
    const result = compute(deliveries);
    expect(result.legalBalls).toBe(5);
    expect(result.overComplete).toBe(false);
    expect(result.phase).toBe("IN_PROGRESS");
  });

  it("completes a non-six-ball over when balls per over is customised", () => {
    const result = compute(dots(4, "b1"), {
      rules: rules({ ballsPerOver: 4 }),
    });
    expect(result.legalBalls).toBe(4);
    expect(result.overComplete).toBe(true);
    expect(result.awaitingNextBowler).toBe(true);
    expect(result.nextOverNumber).toBe(2);
  });

  it("leaves the over-complete screen once the new over starts with a wide", () => {
    const deliveries = [
      ...dots(6, "b1"),
      ball(7, { bowlerId: "b2", wideRuns: 1 }),
    ];
    const result = compute(deliveries, { bowlerId: "b2" });
    expect(result.legalBalls).toBe(6);
    expect(result.overComplete).toBe(false);
    expect(result.awaitingNextBowler).toBe(false);
    expect(result.bowlerId).toBe("b2");
    expect(result.phase).toBe("IN_PROGRESS");
  });
});

describe("over state machine - bowler eligibility", () => {
  it("rejects the previous bowler for consecutive overs", () => {
    const result = compute(dots(6, "b1"), { bowlerId: "b1" });
    expect(result.awaitingNextBowler).toBe(true);
    expect(result.bowlerId).toBeNull();
    expect(result.phase).toBe("AWAITING_NEXT_BOWLER");
  });

  it("allows the previous bowler when consecutive overs are permitted", () => {
    const result = compute(dots(6, "b1"), {
      bowlerId: "b1",
      rules: rules({ allowConsecutiveOvers: true }),
    });
    expect(result.awaitingNextBowler).toBe(false);
    expect(result.bowlerId).toBe("b1");
    expect(result.phase).toBe("OVER_COMPLETE");
  });

  it("rejects a bowler who has used their entire over quota", () => {
    const result = compute(dots(6, "b1"), {
      bowlerId: "b1",
      rules: rules({ allowConsecutiveOvers: true, maxOversPerBowler: 1 }),
    });
    expect(result.awaitingNextBowler).toBe(true);
    expect(result.bowlerId).toBeNull();
  });

  it("accepts a fresh bowler who has not bowled yet", () => {
    const result = compute(dots(6, "b1"), { bowlerId: "b2" });
    expect(result.awaitingNextBowler).toBe(false);
    expect(result.bowlerId).toBe("b2");
  });

  it("rejects a persisted bowler who is not in the bowling XI", () => {
    const result = compute(dots(6, "b1"), { bowlerId: "p9" });
    expect(result.awaitingNextBowler).toBe(true);
    expect(result.bowlerId).toBeNull();
  });
});

describe("over state machine - mid-over changes and undo", () => {
  it("honours a persisted mid-over bowler change", () => {
    const result = compute(dots(3, "b1"), { bowlerId: "b2" });
    expect(result.legalBalls).toBe(3);
    expect(result.overComplete).toBe(false);
    expect(result.awaitingNextBowler).toBe(false);
    expect(result.bowlerId).toBe("b2");
    expect(result.nextOverNumber).toBeNull();
    expect(result.phase).toBe("IN_PROGRESS");
  });

  it("falls back to the delivery bowler when nothing is persisted mid-over", () => {
    const result = compute(dots(3, "b1"));
    expect(result.bowlerId).toBe("b1");
    expect(result.awaitingNextBowler).toBe(false);
  });

  it("reopens the over after an undo of the sixth ball", () => {
    // Five legal balls remain: the over is live again and the previous bowler
    // is still the one bowling.
    const result = compute(dots(5, "b1"), { bowlerId: "b1" });
    expect(result.legalBalls).toBe(5);
    expect(result.overComplete).toBe(false);
    expect(result.awaitingNextBowler).toBe(false);
    expect(result.bowlerId).toBe("b1");
    expect(result.phase).toBe("IN_PROGRESS");
  });
});

describe("over state machine - bowler figures across overs", () => {
  it("gives each bowler only their own over", () => {
    const overOne = dots(6, "b1");
    const overTwo = [
      ball(7, { bowlerId: "b2", batterRuns: 4, boundaryRuns: 4 }),
      ...dots(5, "b2", 8),
    ];
    const result = compute([...overOne, ...overTwo], { bowlerId: "b3" });

    const b1 = result.bowling.find((line) => line.playerId === "b1");
    const b2 = result.bowling.find((line) => line.playerId === "b2");

    expect(b1?.legalBalls).toBe(6);
    expect(b1?.runs).toBe(0);
    expect(b1?.maidens).toBe(1);

    expect(b2?.legalBalls).toBe(6);
    expect(b2?.runs).toBe(4);
    expect(b2?.maidens).toBe(0);

    expect(result.overSummaries).toHaveLength(2);
    expect(result.overSummaries[0]?.bowlerId).toBe("b1");
    expect(result.overSummaries[1]?.bowlerId).toBe("b2");
  });

  it("leaves the previous bowler's figures untouched by the next over", () => {
    const overOne = [ball(1, { bowlerId: "b1", batterRuns: 2 })];
    const restOfOverOne = dots(5, "b1", 2);
    const overTwo = [
      ball(7, { bowlerId: "b2", batterRuns: 6, boundaryRuns: 6 }),
      ...dots(5, "b2", 8),
    ];
    const before = compute([...overOne, ...restOfOverOne]);
    const after = compute([...overOne, ...restOfOverOne, ...overTwo]);

    const b1Before = before.bowling.find((line) => line.playerId === "b1");
    const b1After = after.bowling.find((line) => line.playerId === "b1");
    const b2After = after.bowling.find((line) => line.playerId === "b2");

    expect(b1After?.legalBalls).toBe(b1Before?.legalBalls);
    expect(b1After?.runs).toBe(b1Before?.runs);
    expect(b1After?.maidens).toBe(b1Before?.maidens);
    expect(b2After?.legalBalls).toBe(6);
    expect(b2After?.runs).toBe(6);
  });

  it("credits wickets only to the bowler who took them", () => {
    const overOne = [
      ...dots(5, "b1"),
      ball(6, {
        bowlerId: "b1",
        wicket: {
          type: "bowled",
          dismissedPlayerId: "p1",
          incomingBatterId: "p3",
          fielderId: null,
        },
      }),
    ];
    const overTwo = dots(6, "b2", 7);
    const result = compute([...overOne, ...overTwo], { bowlerId: "b3" });

    expect(result.bowling.find((line) => line.playerId === "b1")?.wickets).toBe(1);
    expect(result.bowling.find((line) => line.playerId === "b2")?.wickets).toBe(0);
  });
});

describe("over state machine - persisted ends", () => {
  it("keeps the delivery log authoritative when both ends are occupied", () => {
    // A row written before the three-run rotation fix can be reversed. The log
    // must win so the fix is not silently undone.
    const result = compute([ball(1)], {
      strikerId: "p2",
      nonStrikerId: "p1",
      honorPersistedEnds: true,
    });
    expect(result.strikerId).toBe("p1");
    expect(result.nonStrikerId).toBe("p2");
  });

  it("honours an explicit end swap when the override is authoritative", () => {
    const result = compute([ball(1)], {
      strikerId: "p2",
      nonStrikerId: "p1",
      honorPersistedEnds: true,
      persistedEndsAuthoritative: true,
    });
    expect(result.strikerId).toBe("p2");
    expect(result.nonStrikerId).toBe("p1");
  });

  it("does not let an authoritative row put a dismissed batter back", () => {
    const deliveries = [
      ball(1, {
        wicket: {
          type: "bowled",
          dismissedPlayerId: "p1",
          incomingBatterId: "p3",
          fielderId: null,
        },
      }),
    ];
    const result = compute(deliveries, {
      strikerId: "p1",
      nonStrikerId: "p2",
      honorPersistedEnds: true,
      persistedEndsAuthoritative: true,
    });
    expect(result.strikerId).toBe("p3");
    expect(result.nonStrikerId).toBe("p2");
  });

  it("keeps deriving the ends on the write path", () => {
    const result = compute([ball(1)], {
      strikerId: "p2",
      nonStrikerId: "p1",
    });
    expect(result.strikerId).toBe("p1");
    expect(result.nonStrikerId).toBe("p2");
  });

  it("does not let a stale reversed row undo a three-run last-ball rotation", () => {
    const deliveries = [
      ...dots(5, "b1"),
      ball(6, {
        bowlerId: "b1",
        strikerId: "p1",
        nonStrikerId: "p2",
        batterRuns: 3,
      }),
    ];
    // Three runs swap the ends, the over end swaps them back, so p1 is on
    // strike for the next over. A stale row claiming p2/p1 must not win.
    const result = compute(deliveries, {
      strikerId: "p2",
      nonStrikerId: "p1",
      bowlerId: "b2",
      honorPersistedEnds: true,
    });
    expect(result.strikerId).toBe("p1");
    expect(result.nonStrikerId).toBe("p2");
    expect(result.bowlerId).toBe("b2");
  });

  it("reflects a batter brought in at a vacant end", () => {
    const deliveries = [
      ball(1, {
        wicket: {
          type: "bowled",
          dismissedPlayerId: "p1",
          incomingBatterId: null,
          fielderId: null,
        },
      }),
    ];
    const before = compute(deliveries);
    expect(before.strikerId).toBeNull();
    expect(before.awaitingNextBatter).toBe(true);

    const filled = compute(deliveries, {
      strikerId: "p3",
      nonStrikerId: "p2",
      honorPersistedEnds: true,
    });
    expect(filled.strikerId).toBe("p3");
    expect(filled.nonStrikerId).toBe("p2");
    expect(filled.awaitingNextBatter).toBe(false);
  });

  it("refuses to put a dismissed batter back at the crease", () => {
    const deliveries = [
      ball(1, {
        wicket: {
          type: "bowled",
          dismissedPlayerId: "p1",
          incomingBatterId: "p3",
          fielderId: null,
        },
      }),
    ];
    const result = compute(deliveries, {
      strikerId: "p1",
      nonStrikerId: "p2",
      honorPersistedEnds: true,
    });
    expect(result.strikerId).toBe("p3");
    expect(result.nonStrikerId).toBe("p2");
  });
});

describe("over state machine - format presets", () => {
  it.each(["T10", "T20", "ODI"] as const)(
    "%s completes an over after six legal balls",
    (format) => {
      const result = compute(dots(6, "b1"), { rules: presetFor(format) });
      expect(result.legalBalls).toBe(6);
      expect(result.overComplete).toBe(true);
      expect(result.awaitingNextBowler).toBe(true);
      expect(result.nextOverNumber).toBe(2);
    },
  );

  it("completes a custom eight-ball over", () => {
    const result = compute(dots(8, "b1"), {
      rules: rules({ ballsPerOver: 8, oversPerInnings: 5 }),
    });
    expect(result.legalBalls).toBe(8);
    expect(result.overComplete).toBe(true);
    expect(result.awaitingNextBowler).toBe(true);
    expect(result.nextOverNumber).toBe(2);
  });
});

describe("over state machine - wickets and incoming batters", () => {
  it("waits for the next batter when a wicket leaves an end vacant", () => {
    const result = compute([
      ball(1, {
        wicket: {
          type: "bowled",
          dismissedPlayerId: "p1",
          incomingBatterId: null,
          fielderId: null,
        },
      }),
    ]);
    expect(result.awaitingNextBatter).toBe(true);
    expect(result.strikerId).toBeNull();
    expect(result.phase).toBe("AWAITING_NEXT_BATTER");
  });

  it("continues immediately when the incoming batter is supplied", () => {
    const result = compute([
      ball(1, {
        wicket: {
          type: "bowled",
          dismissedPlayerId: "p1",
          incomingBatterId: "p3",
          fielderId: null,
        },
      }),
    ]);
    expect(result.awaitingNextBatter).toBe(false);
    expect(result.strikerId).toBe("p3");
    expect(result.phase).toBe("IN_PROGRESS");
  });

  it("prefers the incoming batter over the bowler prompt on a last-ball wicket", () => {
    const deliveries = [
      ...dots(5, "b1"),
      ball(6, {
        bowlerId: "b1",
        wicket: {
          type: "bowled",
          dismissedPlayerId: "p1",
          incomingBatterId: null,
          fielderId: null,
        },
      }),
    ];
    const result = compute(deliveries);
    expect(result.overComplete).toBe(true);
    expect(result.awaitingNextBatter).toBe(true);
    expect(result.phase).toBe("AWAITING_NEXT_BATTER");
  });
});

describe("over state machine - innings completion", () => {
  it("does not ask for another bowler when the over limit ends the innings", () => {
    const result = compute(dots(6, "b1"), {
      rules: rules({ oversPerInnings: 1 }),
    });
    expect(result.isComplete).toBe(true);
    expect(result.completionReason).toBe("overs_completed");
    expect(result.overComplete).toBe(false);
    expect(result.awaitingNextBowler).toBe(false);
    expect(result.phase).toBe("INNINGS_COMPLETE");
    expect(result.nextOverNumber).toBeNull();
  });
});
