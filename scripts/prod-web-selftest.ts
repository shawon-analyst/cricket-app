/**
 * Production browser check for the public web app.
 *
 * Drives the deployed site with a real Chromium browser: registration, private
 * dashboard, sign out, sign in, and account deletion. It also asserts that every
 * `/api/*` call is same-origin, so a stale `VITE_CLOUD_API_URL` cannot slip into
 * the Vercel bundle unnoticed.
 *
 * Usage:
 *   PROD_URL=https://your-app.vercel.app npm run prod:webcheck
 */
import assert from "node:assert/strict";

import { chromium } from "@playwright/test";

const base = (process.env.PROD_URL ?? "https://cricket-app-shawon.vercel.app").replace(
  /\/+$/,
  "",
);
const email = `prod-web-${Date.now()}@example.com`;
const password = "CorrectHorseBattery9!";

async function main() {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();

  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];
  const apiOrigins = new Set<string>();

  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("requestfailed", (request) => {
    failedRequests.push(`${request.method()} ${request.url()}`);
  });
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/")) apiOrigins.add(url.origin);
  });

  try {
    await page.goto(`${base}/register`, { waitUntil: "networkidle" });
    await page.getByLabel("Full name").fill("Production Browser Test");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();

    await page.waitForURL("**/dashboard", { timeout: 30_000 });
    await page.getByRole("button", { name: /sign out/i }).waitFor();
    console.log("  ✓ registration reaches the production dashboard");

    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL("**/login", { timeout: 30_000 });
    console.log("  ✓ sign out returns to the login page");

    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Enter match control" }).click();
    await page.waitForURL("**/dashboard", { timeout: 30_000 });
    await page.getByRole("button", { name: /sign out/i }).waitFor();
    console.log("  ✓ cross-session sign-in restores the dashboard");

    assert.deepEqual(
      [...apiOrigins],
      [base],
      `API calls must be same-origin, saw: ${[...apiOrigins].join(", ")}`,
    );
    console.log("  ✓ every API call used the deployment origin");

    const cleanup = await page.request.delete(`${base}/api/auth/account`, {
      data: { password, confirmation: "DELETE" },
    });
    assert.equal(cleanup.status(), 200, "account cleanup should succeed");
    console.log("  ✓ test account deleted");

    assert.deepEqual(consoleErrors, [], `console errors: ${consoleErrors.join(" | ")}`);
    assert.deepEqual(failedRequests, [], `failed requests: ${failedRequests.join(" | ")}`);

    console.log(`\nProduction web check passed for ${base}.`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error("Production web check failed:", error);
  process.exit(1);
});
