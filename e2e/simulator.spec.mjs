import { test, expect } from "@playwright/test";
import { signInFresh } from "./helpers.mjs";

// The stock simulator against the real API: a new user has $1,000 in cash and
// the fixed test price of AAPL is $200 (api-server.mjs).
// Any uncaught error on the page fails the test (a render error once removed the search box).
let pageErrors = [];
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

const summary = (page, label) => page.locator(".account-summary .stat", { hasText: label }).locator(".value");

test("buy shares: preview at the server price, fill, then cash, holdings and history agree", async ({ page }) => {
  await signInFresh(page, "/stock-simulator");
  await expect(summary(page, "Available Cash")).toHaveText("$1,000.00");
  await expect(summary(page, "Unrealized P/L")).toHaveText("+$0.00");

  await page.locator(".stock-search-input").fill("aapl");
  await page.locator('.trade-form input[type="number"]').fill("2");
  await page.locator(".trade-form .btn-primary").click();

  const modal = page.locator(".order-modal");
  await expect(modal).toContainText("AAPL");
  await expect(modal).toContainText("$200.00");
  await expect(modal).toContainText("$400.00");
  await expect(modal).toContainText("$600.00");
  await expect(modal).not.toContainText("Commission");
  await page.screenshot({ path: "e2e/screenshots/simulator-preview.png" });
  await modal.getByRole("button", { name: "Submit Order" }).click();

  await expect(page.locator(".Toastify__toast--success")).toContainText("Successfully bought 2 shares of AAPL");
  await expect(modal).toHaveCount(0);
  await expect(summary(page, "Available Cash")).toHaveText("$600.00");
  await expect(summary(page, "Stock Value")).toHaveText("$400.00");
  await expect(summary(page, "Total Balance")).toHaveText("$1,000.00");
  // The form is cleared, including the search box.
  await expect(page.locator(".stock-search-input")).toHaveValue("");

  const trade = page.locator(".transaction-history .transaction-row", { hasText: "AAPL" });
  await expect(trade).toHaveCount(1);
  await expect(trade).toContainText("-$400.00");

  await page.getByRole("button", { name: "Portfolio" }).click();
  const row = page.locator(".holdings-table tbody tr", { hasText: "AAPL" });
  await expect(row).toContainText("2");
  await expect(row).toContainText("$200.00");
  await expect(row).toContainText("$400.00");
  await page.screenshot({ path: "e2e/screenshots/simulator-portfolio.png", fullPage: true });
});

test("orders the server rejects say why, and nothing changes", async ({ page }) => {
  await signInFresh(page, "/stock-simulator");
  await expect(summary(page, "Available Cash")).toHaveText("$1,000.00");

  // Selling shares you do not own.
  await page.locator(".stock-search-input").fill("MSFT");
  await page.locator('.trade-form input[type="number"]').fill("1");
  await page.locator(".trade-form select").selectOption("sell");
  await page.locator(".trade-form .btn-primary").click();
  await page.locator(".order-modal").getByRole("button", { name: "Submit Order" }).click();
  await expect(page.locator(".Toastify__toast--error")).toContainText("Order Failed: cannot sell 1 MSFT; only 0 held");
  await expect(summary(page, "Available Cash")).toHaveText("$1,000.00");

  // A share count that is not a whole number never reaches the server.
  await page.locator(".order-modal").getByRole("button", { name: "CLEAR ORDER" }).click().catch(() => {});
  await page.locator(".stock-search-input").fill("AAPL");
  await page.locator('.trade-form input[type="number"]').fill("1.5");
  await page.locator(".trade-form .btn-primary").click();
  await expect(page.locator(".Toastify__toast--error", { hasText: "Enter a symbol and a whole number of shares." })).toBeVisible();
  await expect(page.locator(".order-modal")).toHaveCount(0);
});

test("the quiz tab asks a question, marks the answer and keeps score", async ({ page }) => {
  await signInFresh(page, "/stock-simulator");
  await page.getByRole("button", { name: "Quiz" }).click();
  await expect(page.locator(".question")).toHaveText("What does buying one share of a company give you?");
  await page.getByRole("button", { name: "A small piece of ownership" }).click();
  await expect(page.locator(".quiz-feedback")).toContainText("Correct!");
  await expect(page.locator(".quiz-feedback")).toContainText("Score: 1 / 1");
  await page.getByRole("button", { name: "Next question" }).click();
  await page.getByRole("button", { name: "It rose 30% this year" }).click();
  await expect(page.locator(".quiz-feedback")).toContainText("Not quite.");
  await expect(page.locator(".option-btn.correct")).toHaveText("Its price is 30 times its yearly earnings per share");
  await expect(page.locator(".quiz-feedback")).toContainText("Score: 1 / 2");
});
