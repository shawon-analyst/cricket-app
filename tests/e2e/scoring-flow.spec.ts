import { expect, test, type Page } from "@playwright/test";
import { registerViaUi, startQuickMatch, uniqueEmail } from "./helpers";

test.use({ viewport: { width: 390, height: 844 } });

interface Computation {
  legalBalls: number;
  overComplete: boolean;
  awaitingNextBowler: boolean;
  bowlerId: string | null;
  strikerId: string | null;
  nonStrikerId: string | null;
  phase: string;
  bowling: { playerId: string; legalBalls: number; runs: number }[];
}

async function fetchState(page: Page, matchId: string) {
  const response = await page.request.get(`/api/matches/${matchId}`);
  expect(response.ok()).toBeTruthy();
  const body = (await response.json()) as {
    state: {
      players: { playerId: string; name: string }[];
      currentInnings: { computation: Computation } | null;
      latestDeliveries: { strikerId: string; nonStrikerId: string }[];
    };
  };
  return body.state;
}

async function waitForComputation(
  page: Page,
  matchId: string,
  predicate: (computation: Computation) => boolean,
  timeout = 20_000,
): Promise<Computation> {
  const startedAt = Date.now();
  let last: Computation | null = null;
  while (Date.now() - startedAt < timeout) {
    const state = await fetchState(page, matchId);
    last = state.currentInnings?.computation ?? null;
    if (last && predicate(last)) return last;
    await page.waitForTimeout(200);
  }
  throw new Error(
    `Timed out waiting for the innings state. Last: ${JSON.stringify(last)}`,
  );
}

test("second over requires a new bowler and a three rotates the strike", async ({
  page,
}) => {
  await registerViaUi(page, "Strike Owner", uniqueEmail("strike"));

  const matchId = await startQuickMatch(page, {
    homeName: "Strike XI",
    homePlayers: [
      "Aarav",
      "Bilal",
      "Chetan",
      "Dev",
      "Eshan",
      "Farhan",
      "Gaurav",
      "Harsh",
      "Ishan",
      "Jatin",
      "Karan",
    ],
    awayName: "Bowl XI",
    awayPlayers: [
      "Liam",
      "Mason",
      "Noah",
      "Owen",
      "Parker",
      "Quinn",
      "Rohan",
      "Sam",
      "Tariq",
      "Umar",
      "Vikram",
    ],
  });

  const dot = page.getByRole("button", { name: /^0\s*dot$/i });
  await expect(dot).toBeEnabled();

  // The opening bowler is the first player in the bowling XI.
  const openingState = await fetchState(page, matchId);
  const liamId = openingState.players.find((p) => p.name === "Liam")?.playerId;
  const masonId = openingState.players.find((p) => p.name === "Mason")?.playerId;
  expect(liamId).toBeTruthy();
  expect(masonId).toBeTruthy();

  // --- Bug 1: complete the first over with six legal balls -------------------
  for (let ball = 1; ball <= 6; ball += 1) {
    await dot.click();
    await waitForComputation(page, matchId, (c) => c.legalBalls === ball);
  }

  const overComplete = await waitForComputation(
    page,
    matchId,
    (c) => c.overComplete,
  );
  expect(overComplete.phase).toBe("AWAITING_NEXT_BOWLER");
  expect(overComplete.awaitingNextBowler).toBe(true);
  expect(overComplete.bowlerId).toBeNull();

  await expect(page.getByText("OVER COMPLETED")).toBeVisible();
  await expect(page.getByText("Select next bowler")).toBeVisible();

  // The previous bowler cannot bowl consecutive overs.
  const previousBowler = page.getByRole("button", { name: /Liam/ });
  await expect(previousBowler).toBeDisabled();

  // Selecting the next bowler persists it and unlocks START NEXT OVER.
  await page.getByRole("button", { name: /Mason/ }).click();
  const selected = await waitForComputation(
    page,
    matchId,
    (c) => !c.awaitingNextBowler,
  );
  expect(selected.bowlerId).toBe(masonId);

  const startNextOver = page.getByRole("button", { name: /START NEXT OVER/i });
  await expect(startNextOver).toBeVisible();
  await startNextOver.click();
  await expect(page.getByText("OVER COMPLETED")).toBeHidden();
  await expect(dot).toBeEnabled();

  // --- Bug 2: three completed runs exchange the ends ------------------------
  const beforeThree = await waitForComputation(
    page,
    matchId,
    (c) => c.legalBalls === 6 && c.bowlerId === masonId,
  );
  const strikerBefore = beforeThree.strikerId;
  const nonStrikerBefore = beforeThree.nonStrikerId;
  expect(strikerBefore).not.toBeNull();
  expect(nonStrikerBefore).not.toBeNull();

  await page.getByRole("button", { name: /^3\s*runs$/i }).click();
  const afterThree = await waitForComputation(
    page,
    matchId,
    (c) => c.legalBalls === 7,
  );

  expect(afterThree.strikerId).toBe(nonStrikerBefore);
  expect(afterThree.nonStrikerId).toBe(strikerBefore);

  // --- Bowler figures: the new bowler owns only the new over ----------------
  const mason = afterThree.bowling.find((line) => line.playerId === masonId);
  const liam = afterThree.bowling.find((line) => line.playerId === liamId);
  expect(mason?.legalBalls).toBe(1);
  expect(mason?.runs).toBe(3);
  expect(liam?.legalBalls).toBe(6);
  expect(liam?.runs).toBe(0);

  // --- State survives a refresh ---------------------------------------------
  await page.reload();
  const reloaded = await waitForComputation(
    page,
    matchId,
    (c) => c.legalBalls === 7,
  );
  expect(reloaded.bowlerId).toBe(masonId);
  expect(reloaded.strikerId).toBe(nonStrikerBefore);
  expect(reloaded.nonStrikerId).toBe(strikerBefore);

  // --- An explicit end swap is honoured for the next ball -------------------
  const swapStriker = reloaded.nonStrikerId;
  const swapNonStriker = reloaded.strikerId;
  expect(swapStriker).not.toBeNull();
  expect(swapNonStriker).not.toBeNull();

  const swapResponse = await page.request.post(
    `/api/matches/${matchId}/players`,
    {
      data: { strikerId: swapStriker, nonStrikerId: swapNonStriker },
    },
  );
  expect(swapResponse.ok()).toBeTruthy();

  const swapped = await waitForComputation(
    page,
    matchId,
    (c) => c.strikerId === swapStriker,
  );
  expect(swapped.strikerId).toBe(swapStriker);
  expect(swapped.nonStrikerId).toBe(swapNonStriker);

  // A dot ball keeps the swapped striker facing, proving the override reached
  // the delivery log rather than being silently re-derived.
  await dot.click();
  await waitForComputation(page, matchId, (c) => c.legalBalls === 8);
  const stateAfterSwap = await fetchState(page, matchId);
  const lastDelivery = stateAfterSwap.latestDeliveries.at(-1);
  expect(lastDelivery?.strikerId).toBe(swapStriker);
  expect(lastDelivery?.nonStrikerId).toBe(swapNonStriker);
});
