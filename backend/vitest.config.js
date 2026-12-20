import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    root: new URL(".", import.meta.url).pathname,
    include: ["tests/**/*.test.js"],
    environment: "node",
    setupFiles: ["tests/helpers/env.js"],
    globalSetup: ["tests/helpers/globalSetup.js"],
    testTimeout: 30_000,
    hookTimeout: 120_000, // first run downloads a MongoDB binary
    pool: "forks",
    // Legacy routes log a lot; keep test output readable.
    onConsoleLog: () => false,
  },
});
