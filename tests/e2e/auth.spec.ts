import { expect, test } from "@playwright/test";
import { PASSWORD, registerViaUi, uniqueEmail } from "./helpers";

test("register, sign out and sign back in", async ({ page }) => {
  const email = uniqueEmail("auth");
  await registerViaUi(page, "Auth Tester", email);

  await expect(page).toHaveURL(/\/dashboard/);
  await expect(
    page.getByRole("heading", { name: /Good to see you, Auth/i }),
  ).toBeVisible();

  await page.goto("/settings");
  await page.getByRole("button", { name: /Sign out/i }).click();
  await page.waitForURL("**/login");

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: /Enter match control/i }).click();
  await page.waitForURL("**/dashboard");
  await expect(
    page.getByRole("heading", { name: /Good to see you, Auth/i }),
  ).toBeVisible();
});

test("duplicate email is rejected", async ({ page }) => {
  const email = uniqueEmail("dupe");
  await registerViaUi(page, "First Owner", email);
  await page.goto("/settings");
  await page.getByRole("button", { name: /Sign out/i }).click();
  await page.waitForURL("**/login");

  await page.goto("/register");
  await page.getByLabel("Full name").fill("Second Owner");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: /Create account/i }).click();

  await expect(
    page.getByText(/An account with that email already exists/i),
  ).toBeVisible();
});
