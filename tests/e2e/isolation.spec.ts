import { expect, test } from "@playwright/test";
import {
  apiGet,
  apiPost,
  registerViaUi,
  startQuickMatch,
  uniqueEmail,
} from "./helpers";

test("two accounts have isolated matches and private scoreboards", async ({
  page,
  browser,
}) => {
  await registerViaUi(page, "Alpha Owner", uniqueEmail("alpha"));

  const matchId = await startQuickMatch(page, {
    homeName: "Alpha Five",
    homePlayers: ["A One", "A Two", "A Three", "A Four", "A Five"],
    awayName: "Beta Seven",
    awayPlayers: ["B One", "B Two", "B Three", "B Four", "B Five", "B Six", "B Seven"],
  });

  await expect(page.locator(".score-glow")).toContainText("0/0");
  await page.getByRole("button", { name: /^4\s*four$/i }).click();
  await expect(page.locator(".score-glow")).toContainText("4/0");

  const listA = await apiGet<{
    matches: { match: { shareCode: string } }[];
  }>(page, "/api/matches");
  expect(listA.status).toBe(200);
  expect(listA.body.matches).toHaveLength(1);
  const shareCode = listA.body.matches[0].match.shareCode;
  expect(shareCode).toHaveLength(8);

  const contextB = await browser.newContext();
  const pageB = await contextB.newPage();
  await registerViaUi(pageB, "Beta Owner", uniqueEmail("beta"));

  const listB = await apiGet<{ matches: unknown[] }>(pageB, "/api/matches");
  expect(listB.status).toBe(200);
  expect(listB.body.matches).toHaveLength(0);

  const playersB = await apiGet<{ players: unknown[] }>(pageB, "/api/players");
  expect(playersB.body.players).toHaveLength(0);

  const crossRead = await apiGet(pageB, `/api/matches/${matchId}`);
  expect(crossRead.status).toBe(404);

  const crossWrite = await apiPost(
    pageB,
    `/api/matches/${matchId}/deliveries`,
    {
      batterRuns: 6,
      boundaryRuns: 6,
      idempotencyKey: `cross-${Date.now()}`,
    },
  );
  expect(crossWrite.status).toBe(404);

  // The share code is the only public path, and it is read-only.
  await pageB.goto(`/live/${shareCode}`);
  await expect(pageB.getByText(/Alpha Five vs Beta Seven/).first()).toBeVisible();
  await expect(pageB.locator(".score-glow")).toContainText("4/0");

  await contextB.close();
});
