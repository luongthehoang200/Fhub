import { test, expect } from "@playwright/test";

test.describe.configure({ mode: "serial" });

async function signIn(page) {
  // A new user per test: no positions or audit rows left over from earlier runs or retries.
  const { email, password } = await (await page.request.post("http://localhost:8890/__e2e/users")).json();
  await page.goto("/login?redirect=/agents");
  await page.locator("#username").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/agents/);
  await expect(page.getByRole("heading", { name: "AI Agents" })).toBeVisible();
}

test("signed-out users are sent to login", async ({ page }) => {
  await page.goto("/agents");
  await expect(page).toHaveURL(/\/login/);
});

test("research run streams steps and shows a fact-checked, cited answer", async ({ page }) => {
  await signIn(page);
  await page.getByPlaceholder(/Compare NVDA and AMD/).fill("How is Apple valued right now?");
  await page.getByRole("button", { name: "Run research" }).click();

  await expect(page.getByText(/Fact-checked: \d+ figures match tool data/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Plan: 2 sub-task(s)")).toBeVisible();
  await expect(page.getByText("Tool: get_quote")).toBeVisible();
  await expect(page.locator(".answer-body h4")).toHaveText("Apple at a glance");
  await expect(page.locator(".answer-body strong")).toHaveText("$200");
  const sources = page.locator(".evidence li");
  await expect(sources.first()).toContainText("get_quote");
  await expect(sources.first()).toContainText("fake");

  await page.locator(".answer-body .cite").first().click();
  await expect(page.locator(".evidence li.highlight")).toHaveCount(1);
  await page.screenshot({ path: "e2e/screenshots/research.png", fullPage: true });
});

test("portfolio agent waits for approval, then fills at the server price", async ({ page }) => {
  await signIn(page);
  await page.getByRole("tab", { name: /Portfolio agent/ }).click();
  await page.getByPlaceholder(/Reduce my concentration risk/).fill("Put some cash into a broad ETF");
  await page.getByRole("button", { name: "Propose trades" }).click();

  const card = page.locator(".approval");
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(card.getByRole("cell", { name: "SPY", exact: true })).toBeVisible();
  await expect(page.locator("table.weights")).toContainText("30.0%");
  await page.screenshot({ path: "e2e/screenshots/approval.png", fullPage: true });

  await card.getByRole("button", { name: /Approve 1 order/ }).click();
  await expect(page.getByText("Status: orders sent")).toBeVisible();
  await expect(page.locator(".result table")).toContainText("filled (fake)");

  await page.getByRole("tab", { name: /Audit log/ }).click();
  await page.waitForTimeout(250); // let the tab's fade-in finish before the screenshot
  const rows = page.locator(".panel:visible table.tokens tbody tr");
  await expect(rows).toHaveCount(3); // fill, approval, proposal
  await expect(rows.first()).toContainText("buy 3 SPY at $100.00");
  await expect(rows.nth(1)).toContainText("approved as proposed");
  await page.screenshot({ path: "e2e/screenshots/audit.png", fullPage: true });
});

test("MCP tokens are shown once and can be revoked", async ({ page }) => {
  await signIn(page);
  await page.getByRole("tab", { name: /MCP access/ }).click();
  await page.getByPlaceholder(/Token name/).fill("Claude Desktop");
  await page.getByRole("button", { name: "Create token" }).click();
  await expect(page.locator(".new-token .token")).toHaveText(/^fhub_pat_/);
  await expect(page.locator(".new-token pre")).toContainText("mcp-remote");
  await expect(page.locator(".panel:visible table.tokens tbody tr")).toHaveCount(1);
  await page.screenshot({ path: "e2e/screenshots/mcp.png", fullPage: true });
  await page.getByRole("button", { name: "Revoke" }).click();
  await expect(page.locator(".panel:visible table.tokens")).toHaveCount(0);
});
