import { expect, test } from "@playwright/test";
import { registerViaUi, startQuickMatch, uniqueEmail } from "./helpers";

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

  const listA = await page.request.get("/api/matches");
  expect(listA.status()).toBe(200);
  const bodyA = await listA.json();
  expect(bodyA.matches).toHaveLength(1);
  const shareCode = bodyA.matches[0].match.shareCode as string;
  expect(shareCode).toHaveLength(8);

  const contextB = await browser.newContext();
  const pageB = await contextB.newPage();
  await registerViaUi(pageB, "Beta Owner", uniqueEmail("beta"));

  const listB = await pageB.request.get("/api/matches");
  expect(listB.status()).toBe(200);
  expect((await listB.json()).matches).toHaveLength(0);

  const playersB = await pageB.request.get("/api/players");
  expect((await playersB.json()).players).toHaveLength(0);

  const crossRead = await pageB.request.get(`/api/matches/${matchId}`);
  expect(crossRead.status()).toBe(404);

  const crossWrite = await pageB.request.post(
    `/api/matches/${matchId}/deliveries`,
    {
      headers: { Origin: "http://localhost:3100" },
      data: {
        batterRuns: 6,
        boundaryRuns: 6,
        idempotencyKey: `cross-${Date.now()}`,
      },
    },
  );
  expect(crossWrite.status()).toBe(404);

  // The share code is the only public path, and it is read-only.
  await pageB.goto(`/live/${shareCode}`);
  await expect(pageB.getByText(/Alpha Five vs Beta Seven/).first()).toBeVisible();
  await expect(pageB.locator(".score-glow")).toContainText("4/0");

  await contextB.close();
});
