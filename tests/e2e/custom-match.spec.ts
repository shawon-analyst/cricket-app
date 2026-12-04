import { test, expect } from "@playwright/test";
import { registerViaUi, uniqueEmail } from "./helpers";

const CUSTOM_PLAYERS = {
  homePlayers: ["Asha Rao", "Bilal Khan", "Chen Wei"],
  awayPlayers: ["Diya Patel", "Eshan Roy", "Farah Ali"],
};

test("custom 3-a-side match starts and keeps its rules", async ({ page }) => {
  await registerViaUi(page, "Custom Scorer", uniqueEmail("custom"));

  await page.goto("/matches/new");
  await page.getByLabel("Team name").first().fill("Custom A");
  for (let count = 11; count > 3; count -= 1) {
    await page.getByLabel("Remove a player from Team A").click();
  }
  await page.getByLabel("Team name").nth(1).fill("Custom B");
  for (let count = 11; count > 3; count -= 1) {
    await page.getByLabel("Remove a player from Team B").click();
  }
  for (let index = 0; index < 3; index += 1) {
    await page
      .getByLabel(`Team A player ${index + 1}`, { exact: true })
      .fill(CUSTOM_PLAYERS.homePlayers[index]);
    await page
      .getByLabel(`Team B player ${index + 1}`, { exact: true })
      .fill(CUSTOM_PLAYERS.awayPlayers[index]);
  }

  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(
    page.getByRole("heading", { name: "Match configuration" }),
  ).toBeVisible();

  await page.getByRole("button", { name: /^Custom/ }).first().click();
  await expect(page.getByText("Custom builder")).toBeVisible();
  await page.locator("#total-innings").fill("2");

  await expect(page.getByLabel("Overs per innings")).toHaveValue("20");
  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(page.getByRole("heading", { name: "Toss" })).toBeVisible();

  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(
    page.getByRole("heading", { name: "Confirm & start" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Start match/i }).click();
  await page.waitForURL(/\/matches\/[^/]+\/live/);

  const matchId = page.url().split("/matches/")[1]?.split("/")[0] ?? "";
  expect(matchId.length).toBeGreaterThan(10);

  await page.goto(`/matches/${matchId}/scorecard`);
  await expect(page.getByText("Custom A").first()).toBeVisible();
  await expect(page.getByText("Custom B").first()).toBeVisible();
});

test("custom match blocks zero overs with a specific message", async ({ page }) => {
  await registerViaUi(page, "Custom Guard", uniqueEmail("custom-guard"));

  await page.goto("/matches/new");
  await page.getByLabel("Team name").first().fill("Guard A");
  await page.getByLabel("Team name").nth(1).fill("Guard B");
  for (let count = 11; count > 2; count -= 1) {
    await page.getByLabel("Remove a player from Team A").click();
    await page.getByLabel("Remove a player from Team B").click();
  }
  for (let index = 0; index < 2; index += 1) {
    await page
      .getByLabel(`Team A player ${index + 1}`, { exact: true })
      .fill(`Guard A${index + 1}`);
    await page
      .getByLabel(`Team B player ${index + 1}`, { exact: true })
      .fill(`Guard B${index + 1}`);
  }
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.getByRole("button", { name: /^Custom/ }).first().click();

  await page.getByLabel("Overs per innings").fill("0");
  await page.getByRole("button", { name: /^Continue/ }).click();

  await expect(
    page.getByText(/Overs must be a positive whole number/).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Match configuration" }),
  ).toBeVisible();
});
