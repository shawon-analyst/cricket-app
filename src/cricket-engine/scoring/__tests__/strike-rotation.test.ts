import { describe, expect, it } from "vitest";
import {
  completedRunsForRotation,
  rotateStrike,
  type StrikeRotationInput,
} from "@/cricket-engine";

function rotate(overrides: Partial<StrikeRotationInput> = {}) {
  return rotateStrike({
    strikerId: "p1",
    nonStrikerId: "p2",
    completedRuns: 0,
    boundaryType: 0,
    isLegalDelivery: true,
    isOverComplete: false,
    ...overrides,
  });
}

describe("rotateStrike - completed running runs", () => {
  it("keeps the striker on zero runs", () => {
    const result = rotate({ completedRuns: 0 });
    expect(result.strikerId).toBe("p1");
    expect(result.nonStrikerId).toBe("p2");
    expect(result.rotatedForRuns).toBe(false);
  });

  it("exchanges ends after one run", () => {
    const result = rotate({ completedRuns: 1 });
    expect(result.strikerId).toBe("p2");
    expect(result.nonStrikerId).toBe("p1");
    expect(result.rotatedForRuns).toBe(true);
  });

  it("does not exchange ends after two runs", () => {
    const result = rotate({ completedRuns: 2 });
    expect(result.strikerId).toBe("p1");
    expect(result.nonStrikerId).toBe("p2");
    expect(result.rotatedForRuns).toBe(false);
  });

  it("exchanges ends after three completed runs", () => {
    const result = rotate({ completedRuns: 3 });
    expect(result.strikerId).toBe("p2");
    expect(result.nonStrikerId).toBe("p1");
    expect(result.rotatedForRuns).toBe(true);
    expect(result.completedRuns).toBe(3);
  });

  it("does not exchange ends for four running runs", () => {
    const result = rotate({ completedRuns: 4, boundaryType: 0 });
    expect(result.strikerId).toBe("p1");
    expect(result.rotatedForRuns).toBe(false);
  });

  it("exchanges ends for five running runs", () => {
    const result = rotate({ completedRuns: 5 });
    expect(result.strikerId).toBe("p2");
    expect(result.rotatedForRuns).toBe(true);
  });

  it("never exchanges ends for a four boundary", () => {
    const result = rotate({ completedRuns: 4, boundaryType: 4 });
    expect(result.strikerId).toBe("p1");
    expect(result.rotatedForRuns).toBe(false);
  });

  it("never exchanges ends for a six boundary", () => {
    const result = rotate({ completedRuns: 6, boundaryType: 6 });
    expect(result.strikerId).toBe("p1");
    expect(result.rotatedForRuns).toBe(false);
  });

  it("treats an explicit boundary as non-rotating even with odd input", () => {
    // Defensive: callers should pass 4 or 6, but the boundary guard must win.
    const result = rotate({ completedRuns: 3, boundaryType: 4 });
    expect(result.strikerId).toBe("p1");
    expect(result.rotatedForRuns).toBe(false);
  });

  it("sanitises negative and fractional completed runs", () => {
    expect(rotate({ completedRuns: -3 }).strikerId).toBe("p1");
    expect(rotate({ completedRuns: 3.9 }).strikerId).toBe("p2");
  });
});

describe("rotateStrike - extras and penalties", () => {
  it("ignores the wide penalty itself", () => {
    expect(
      completedRunsForRotation({
        batterRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        wideRuns: 1,
        widePenalty: 1,
      }),
    ).toBe(0);
    expect(rotate({ completedRuns: 0, nonRotatingRuns: 1 }).strikerId).toBe("p1");
  });

  it("rotates for one extra run run on a wide", () => {
    expect(
      completedRunsForRotation({
        batterRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        wideRuns: 2,
        widePenalty: 1,
      }),
    ).toBe(1);
    expect(rotate({ completedRuns: 1 }).strikerId).toBe("p2");
  });

  it("does not rotate for two extra runs run on a wide", () => {
    expect(
      completedRunsForRotation({
        batterRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        wideRuns: 3,
        widePenalty: 1,
      }),
    ).toBe(2);
    expect(rotate({ completedRuns: 2 }).strikerId).toBe("p1");
  });

  it("ignores the no-ball penalty itself", () => {
    expect(
      completedRunsForRotation({
        batterRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        wideRuns: 0,
        widePenalty: 1,
      }),
    ).toBe(0);
  });

  it("rotates for one run off the bat on a no-ball", () => {
    expect(
      completedRunsForRotation({
        batterRuns: 1,
        byeRuns: 0,
        legByeRuns: 0,
        wideRuns: 0,
        widePenalty: 1,
      }),
    ).toBe(1);
    expect(rotate({ completedRuns: 1 }).strikerId).toBe("p2");
  });

  it("does not rotate for two runs off the bat on a no-ball", () => {
    expect(rotate({ completedRuns: 2 }).strikerId).toBe("p1");
  });

  it("rotates for one bye", () => {
    expect(
      completedRunsForRotation({
        batterRuns: 0,
        byeRuns: 1,
        legByeRuns: 0,
        wideRuns: 0,
        widePenalty: 1,
      }),
    ).toBe(1);
    expect(rotate({ completedRuns: 1 }).strikerId).toBe("p2");
  });

  it("rotates for three byes", () => {
    expect(
      completedRunsForRotation({
        batterRuns: 0,
        byeRuns: 3,
        legByeRuns: 0,
        wideRuns: 0,
        widePenalty: 1,
      }),
    ).toBe(3);
    expect(rotate({ completedRuns: 3 }).strikerId).toBe("p2");
  });

  it("does not rotate for two leg byes", () => {
    expect(
      completedRunsForRotation({
        batterRuns: 0,
        byeRuns: 0,
        legByeRuns: 2,
        wideRuns: 0,
        widePenalty: 1,
      }),
    ).toBe(2);
    expect(rotate({ completedRuns: 2 }).strikerId).toBe("p1");
  });

  it("never rotates for penalty runs", () => {
    // `nonRotatingRuns` is diagnostic; completedRuns stays zero.
    const result = rotate({ completedRuns: 0, nonRotatingRuns: 5 });
    expect(result.strikerId).toBe("p1");
    expect(result.rotatedForRuns).toBe(false);
  });
});

describe("rotateStrike - over changes", () => {
  it("changes ends at the end of a maiden over", () => {
    const result = rotate({ completedRuns: 0, isOverComplete: true });
    expect(result.strikerId).toBe("p2");
    expect(result.nonStrikerId).toBe("p1");
    expect(result.rotatedForOver).toBe(true);
  });

  it("models one run on the last ball as a genuine double change", () => {
    const result = rotate({ completedRuns: 1, isOverComplete: true });
    expect(result.strikerId).toBe("p1");
    expect(result.nonStrikerId).toBe("p2");
    expect(result.rotatedForRuns).toBe(true);
    expect(result.rotatedForOver).toBe(true);
  });

  it("models two runs on the last ball as an over-only change", () => {
    const result = rotate({ completedRuns: 2, isOverComplete: true });
    expect(result.strikerId).toBe("p2");
    expect(result.nonStrikerId).toBe("p1");
    expect(result.rotatedForRuns).toBe(false);
    expect(result.rotatedForOver).toBe(true);
  });

  it("models three runs on the last ball as a double change", () => {
    const result = rotate({ completedRuns: 3, isOverComplete: true });
    expect(result.strikerId).toBe("p1");
    expect(result.nonStrikerId).toBe("p2");
    expect(result.rotatedForRuns).toBe(true);
    expect(result.rotatedForOver).toBe(true);
  });

  it("does not change ends for an illegal delivery even if the flag is set", () => {
    const result = rotate({
      completedRuns: 0,
      isLegalDelivery: false,
      isOverComplete: true,
    });
    expect(result.strikerId).toBe("p1");
    expect(result.rotatedForOver).toBe(false);
  });
});

describe("rotateStrike - dismissals", () => {
  it("replaces a dismissed striker with the incoming batter", () => {
    const result = rotate({
      dismissal: { dismissedPlayerId: "p1", incomingBatterId: "p3" },
    });
    expect(result.strikerId).toBe("p3");
    expect(result.nonStrikerId).toBe("p2");
    expect(result.replacedStriker).toBe(true);
  });

  it("replaces a dismissed non-striker with the incoming batter", () => {
    const result = rotate({
      dismissal: { dismissedPlayerId: "p2", incomingBatterId: "p3" },
    });
    expect(result.strikerId).toBe("p1");
    expect(result.nonStrikerId).toBe("p3");
    expect(result.replacedNonStriker).toBe(true);
  });

  it("replaces the original striker at the non-striker end after one run", () => {
    const result = rotate({
      completedRuns: 1,
      dismissal: { dismissedPlayerId: "p1", incomingBatterId: "p3" },
    });
    expect(result.strikerId).toBe("p2");
    expect(result.nonStrikerId).toBe("p3");
    expect(result.replacedNonStriker).toBe(true);
  });

  it("replaces the original non-striker at the striker end after one run", () => {
    const result = rotate({
      completedRuns: 1,
      dismissal: { dismissedPlayerId: "p2", incomingBatterId: "p3" },
    });
    expect(result.strikerId).toBe("p3");
    expect(result.nonStrikerId).toBe("p1");
    expect(result.replacedStriker).toBe(true);
  });

  it("leaves the vacated end null when no incoming batter is supplied", () => {
    const result = rotate({
      dismissal: { dismissedPlayerId: "p1" },
    });
    expect(result.strikerId).toBeNull();
    expect(result.nonStrikerId).toBe("p2");
  });

  it("handles a wicket on the last ball of an over", () => {
    const result = rotate({
      completedRuns: 0,
      isOverComplete: true,
      dismissal: { dismissedPlayerId: "p1", incomingBatterId: "p3" },
    });
    expect(result.strikerId).toBe("p2");
    expect(result.nonStrikerId).toBe("p3");
  });

  it("handles a run out on the last ball with one completed run", () => {
    const result = rotate({
      completedRuns: 1,
      isOverComplete: true,
      dismissal: { dismissedPlayerId: "p2", incomingBatterId: "p3" },
    });
    expect(result.strikerId).toBe("p1");
    expect(result.nonStrikerId).toBe("p3");
  });

  it("leaves the ends alone when the dismissed player was not at either end", () => {
    const result = rotate({
      dismissal: { dismissedPlayerId: "p9", incomingBatterId: "p3" },
    });
    expect(result.strikerId).toBe("p1");
    expect(result.nonStrikerId).toBe("p2");
  });
});
