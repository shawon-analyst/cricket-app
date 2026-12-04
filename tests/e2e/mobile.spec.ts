import { expect, test } from "@playwright/test";
import { registerViaUi, uniqueEmail } from "./helpers";

test.use({ viewport: { width: 390, height: 844 } });

test("mobile navigation and forms stay inside the viewport", async ({ page }) => {
  await registerViaUi(page, "Mobile Owner", uniqueEmail("mobile"));
  await page.goto("/dashboard");

  const nav = page.getByRole("navigation", { name: "Primary" });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link", { name: "New match" })).toBeVisible();

  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  await nav.getByRole("link", { name: "New match" }).click();
  await expect(page).toHaveURL(/\/matches\/new/);

  const teamName = page.getByLabel("Team name").first();
  await expect(teamName).toBeVisible();
  const box = await teamName.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

  const wizardOverflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(wizardOverflow).toBeLessThanOrEqual(1);
});

test("scoring buttons are large enough for one-thumb use", async ({ page }) => {
  await registerViaUi(page, "Thumb Owner", uniqueEmail("thumb"));
  await page.goto("/matches/new");

  await page.getByLabel("Team name").first().fill("Thumb XI");
  await page.getByLabel("Team name").nth(1).fill("Pocket XI");
  for (let index = 0; index < 11; index += 1) {
    await page
      .getByLabel(`Team A player ${index + 1}`, { exact: true })
      .fill(`Thumb ${index + 1}`);
    await page
      .getByLabel(`Team B player ${index + 1}`, { exact: true })
      .fill(`Pocket ${index + 1}`);
  }
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.getByRole("button", { name: /Start match/i }).click();
  await page.waitForURL(/\/matches\/[^/]+\/live/);

  const four = page.getByRole("button", { name: /^4\s*four$/i });
  await expect(four).toBeVisible();
  const box = await four.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);

  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
