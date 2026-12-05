import { describe, expect, it } from "vitest";
import { inningsWithEndsOverride } from "@/services/match-compute";

type Event = Parameters<typeof inningsWithEndsOverride>[0][number];
type Delivery = Parameters<typeof inningsWithEndsOverride>[1][number];

function changeEvent(
  inningsId: string,
  at: number,
  changedEnds = true,
): Event {
  return {
    inningsId,
    type: "player_change",
    payload: { changedEnds },
    createdAt: new Date(at),
  } as Event;
}

function delivery(
  inningsId: string,
  at: number,
  isVoided = false,
): Delivery {
  return { inningsId, createdAt: new Date(at), isVoided } as Delivery;
}

describe("inningsWithEndsOverride", () => {
  it("honours an end swap recorded after the latest ball", () => {
    const set = inningsWithEndsOverride(
      [changeEvent("i1", 2_000)],
      [delivery("i1", 1_000)],
    );
    expect(set.has("i1")).toBe(true);
  });

  it("ignores a stale end swap from before the latest ball", () => {
    const set = inningsWithEndsOverride(
      [changeEvent("i1", 1_000)],
      [delivery("i1", 2_000)],
    );
    expect(set.has("i1")).toBe(false);
  });

  it("ignores a player change that did not touch the ends", () => {
    const set = inningsWithEndsOverride(
      [changeEvent("i1", 2_000, false)],
      [delivery("i1", 1_000)],
    );
    expect(set.has("i1")).toBe(false);
  });

  it("ignores a swap made before a ball that was later voided", () => {
    // The voided ball is not part of the innings, so the swap still applies.
    const set = inningsWithEndsOverride(
      [changeEvent("i1", 2_000)],
      [delivery("i1", 3_000, true), delivery("i1", 1_000)],
    );
    expect(set.has("i1")).toBe(true);
  });

  it("keeps innings independent", () => {
    const set = inningsWithEndsOverride(
      [changeEvent("i1", 2_000), changeEvent("i2", 500)],
      [delivery("i1", 1_000), delivery("i2", 1_000)],
    );
    expect(set.has("i1")).toBe(true);
    expect(set.has("i2")).toBe(false);
  });
});
