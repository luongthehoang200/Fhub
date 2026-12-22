import { defineConfig, devices } from "@playwright/test";

// End-to-end tests against the real app: built Vue frontend + Express API with
// an in-memory MongoDB, a scripted LLM and fixed market data.
//   npm run e2e        (builds the frontend first)
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.spec.mjs",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://localhost:4173", trace: "retain-on-failure", ...devices["Desktop Chrome"] },
  webServer: [
    { command: "node e2e/api-server.mjs", port: 8890, timeout: 120_000, reuseExistingServer: !process.env.CI },
    { command: "node e2e/static-server.mjs", port: 4173, reuseExistingServer: !process.env.CI },
  ],
});
