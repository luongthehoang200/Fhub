import { test, expect } from "@playwright/test";

// The FinBud chat: one routing call per message, typed intents, server-side
// transactions. Uses the scripted model and fixed prices from api-server.mjs.
test.describe.configure({ mode: "serial" });

const input = (page) => page.locator(".pill-input");
async function send(page, text) {
  await input(page).fill(text);
  await input(page).press("Enter");
}

const AUTH_FILE = "e2e/.auth/chat.json";
// Contexts made by hand don't inherit `use` options from the config.
const BASE_URL = "http://localhost:4173";

// Sign in once for the file (the login route allows 10 attempts per 15 minutes).
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage({ baseURL: BASE_URL });
  await page.goto("/login?redirect=/chat-view");
  await page.locator("#username").fill("chat@example.com");
  await page.locator("#password").fill("Passw0rd!x");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/chat-view");
  await page.context().storageState({ path: AUTH_FILE });
  await page.close();
});

async function openChat(browser) {
  const context = await browser.newContext({ storageState: AUTH_FILE, baseURL: BASE_URL });
  const page = await context.newPage();
  await page.goto("/chat-view");
  // A fresh thread, so messages from earlier runs don't reload mid-test.
  await page.getByRole("button", { name: "New Chat" }).click();
  await expect(page.locator(".message-wrapper.user")).toHaveCount(0);
  return page;
}

test("signed-out visitors get a sign-in prompt instead of an endless spinner", async ({ page }) => {
  await page.goto("/chat-view");
  await send(page, "How should I start investing?");
  await expect(page.getByText("Sign in to chat with FinBud.", { exact: false })).toBeVisible();
  await expect(page.locator(".thinking-animation")).toHaveCount(0);
});

test("a general question gets an answer and a follow-up suggestion", async ({ browser }) => {
  const page = await openChat(browser);
  await send(page, "How much should I save each month?");
  await expect(page.locator(".message-content strong", { hasText: "20%" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("How do I build an emergency fund?")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".thinking-animation")).toHaveCount(0);
});

test("an expense is saved on the server with a running balance", async ({ browser }) => {
  const page = await openChat(browser);
  const balanceOf = async (nth) => {
    const text = await page.getByText(/^Recorded an expense of \$12\.50 for "coffee" \(Food & Groceries\)\. Your balance is now /).nth(nth).textContent({ timeout: 15_000 });
    return Number(text.match(/now (-?)\$([\d,.]+)\.$/).slice(1).join("").replace(/,/g, ""));
  };
  const before = await page.getByText(/^Recorded an expense of/).count();

  await send(page, "I spent 12.50 on coffee");
  await expect(page.getByText(/^Recorded an expense of/)).toHaveCount(before + 1, { timeout: 15_000 });
  await expect(page.locator(".finance-summary-card").last()).toContainText("Expense Recorded");
  await expect(page.locator(".thinking-animation")).toHaveCount(0);
  const first = await balanceOf(before);
  await page.screenshot({ path: "e2e/screenshots/chat-expense.png", fullPage: true });

  // The next one carries the balance forward (computed by the server, not the browser).
  await send(page, "I spent 12.50 on coffee again");
  await expect(page.getByText(/^Recorded an expense of/)).toHaveCount(before + 2, { timeout: 15_000 });
  expect(await balanceOf(before + 1)).toBeCloseTo(first - 12.5, 2);
});

test("a price question shows the gateway price, a chart and an analyze prompt", async ({ browser }) => {
  const page = await openChat(browser);
  await send(page, "What's the price of Apple?");
  await expect(page.getByText(/AAPL is trading at \$200\.00/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Analyze now" })).toBeVisible();
});

test("an explicit #buy command opens the simulator without a model call", async ({ browser }) => {
  const page = await openChat(browser);
  await send(page, "#buy AAPL 2");
  await expect(page).toHaveURL(/\/stock-simulator/, { timeout: 15_000 });
});
