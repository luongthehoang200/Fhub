import { test, expect } from "@playwright/test";
import { signInFresh } from "./helpers.mjs";

// The goals page against the real API. Each test signs in as a new user.

test("signed-out visitors are sent to log in", async ({ page }) => {
  await page.goto("/goal");
  await expect(page).toHaveURL(/\/login/);
});

test("create a goal, add money, edit it, and delete it; each change survives a reload", async ({ page }) => {
  await signInFresh(page, "/goal");
  page.on("dialog", (d) => d.accept());

  await page.getByRole("button", { name: "Add Goal" }).first().click();
  await page.locator("#title").fill("Emergency fund");
  await page.locator("#category").selectOption("Emergency Fund");
  await page.locator("#targetAmount").fill("1000");
  await page.locator("#currentAmount").fill("100");
  await page.locator("#startDate").fill("2026-12-01");
  await page.locator("#endDate").fill("2027-12-01");
  await page.getByRole("button", { name: "Create Goal" }).click();

  const card = page.locator(".goal-card", { hasText: "Emergency fund" });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("$100");
  await expect(card).toContainText("10%");

  await card.getByRole("button", { name: "Add money to Emergency fund" }).click();
  await page.locator("#amount").fill("150");
  await page.locator(".modal-footer .btn-primary").click();
  await expect(card).toContainText("$250");
  await expect(card).toContainText("25%");

  await page.reload();
  await page.getByRole("button", { name: "Goals", exact: true }).click();
  await expect(card).toContainText("$250");

  await card.getByRole("button", { name: "Edit Emergency fund" }).click();
  await page.locator("#title").fill("Rainy day fund");
  await page.locator(".modal-footer .btn-primary").click();
  const renamed = page.locator(".goal-card", { hasText: "Rainy day fund" });
  await expect(renamed).toHaveCount(1);
  await page.screenshot({ path: "e2e/screenshots/goals.png", fullPage: true });

  await page.reload();
  await page.getByRole("button", { name: "Goals", exact: true }).click();
  await expect(renamed).toContainText("$250");
  await renamed.getByRole("button", { name: "Delete Rainy day fund" }).click();
  await expect(page.locator(".goal-card")).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: "Goals", exact: true }).click();
  await expect(page.locator(".goal-card")).toHaveCount(0);
});

test("income and expenses update the running balance with the right sign", async ({ page }) => {
  await signInFresh(page, "/goal");
  const balance = page.locator(".stat-card.balance h3");
  await expect(balance).toHaveText("$0");

  const add = async (type, description, amount) => {
    await page.getByRole("button", { name: "Add Transaction" }).first().click();
    const modal = page.locator(".modal-content");
    await modal.locator("select").first().selectOption(type);
    await modal.getByPlaceholder("Transaction description").fill(description);
    await modal.getByPlaceholder("Amount").fill(String(amount));
    await modal.getByRole("button", { name: "Add Transaction" }).click();
    await expect(modal).toHaveCount(0);
  };
  await add("Income", "Salary", 2000);
  await expect(balance).toHaveText("$2,000");
  await add("Expense", "Rent", 800);
  await expect(balance).toHaveText("$1,200");
  await page.reload();
  await expect(balance).toHaveText("$1,200");
});
