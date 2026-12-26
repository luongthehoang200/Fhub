import { expect } from "@playwright/test";

export const API = "http://localhost:8890";

/** Signs in as a new user (no state left from other tests) and opens `path`. */
export async function signInFresh(page, path) {
  // Third-party widgets (TradingView, fonts) are not part of these tests and
  // must not make them slow or flaky: only the app and the API are reachable.
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  const { email, password } = await (await page.request.post(`${API}/__e2e/users`)).json();
  await page.goto(`/login?redirect=${encodeURIComponent(path)}`);
  await page.locator("#username").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === path);
  return { email };
}
