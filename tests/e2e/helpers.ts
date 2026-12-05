import { expect, type Page } from "@playwright/test";

export const PASSWORD = "e2e-pass-1234";

export function uniqueEmail(prefix: string): string {
  return `${prefix}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`;
}

export async function registerViaUi(page: Page, name: string, email: string) {
  await page.goto("/register");
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: /Create account/i }).click();
  await page.waitForURL("**/dashboard");
}

/**
 * API calls run inside the page. The previous build had HTTP route handlers;
 * the native build dispatches `/api/*` to an in-process router, so the test
 * must use the same fetch the components do.
 */
export async function apiGet<T = unknown>(
  page: Page,
  path: string,
): Promise<{ status: number; body: T }> {
  return page.evaluate(async (target) => {
    const response = await fetch(target, { cache: "no-store" });
    const text = await response.text();
    return {
      status: response.status,
      body: text ? (JSON.parse(text) as unknown) : null,
    };
  }, path) as Promise<{ status: number; body: T }>;
}

export async function apiPost<T = unknown>(
  page: Page,
  path: string,
  data: unknown,
): Promise<{ status: number; body: T }> {
  return page.evaluate(
    async ({ target, payload }) => {
      const response = await fetch(target, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        cache: "no-store",
      });
      const text = await response.text();
      return {
        status: response.status,
        body: text ? (JSON.parse(text) as unknown) : null,
      };
    },
    { target: path, payload: data },
  ) as Promise<{ status: number; body: T }>;
}

async function fillSide(
  page: Page,
  side: "Team A" | "Team B",
  name: string,
  players: string[],
) {
  await page
    .getByLabel("Team name")
    .nth(side === "Team A" ? 0 : 1)
    .fill(name);
  for (let count = 11; count > players.length; count -= 1) {
    await page.getByLabel(`Remove a player from ${side}`).click();
  }
  for (let index = 0; index < players.length; index += 1) {
    await page
      .getByLabel(`${side} player ${index + 1}`, { exact: true })
      .fill(players[index]);
  }
}

export async function startQuickMatch(
  page: Page,
  options: {
    homeName: string;
    homePlayers: string[];
    awayName: string;
    awayPlayers: string[];
  },
): Promise<string> {
  await page.goto("/matches/new");
  await fillSide(page, "Team A", options.homeName, options.homePlayers);
  await fillSide(page, "Team B", options.awayName, options.awayPlayers);

  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(
    page.getByRole("heading", { name: "Match configuration" }),
  ).toBeVisible();

  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(page.getByRole("heading", { name: "Toss" })).toBeVisible();

  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(
    page.getByRole("heading", { name: "Confirm & start" }),
  ).toBeVisible();
  await expect(page.getByText("Max wickets")).toBeVisible();

  await page.getByRole("button", { name: /Start match/i }).click();
  await page.waitForURL(/\/matches\/[^/]+\/live/);
  const matchId = page.url().split("/matches/")[1]?.split("/")[0] ?? "";
  expect(matchId.length).toBeGreaterThan(10);
  return matchId;
}
