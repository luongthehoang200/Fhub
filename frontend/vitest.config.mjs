import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "node",
    // The integration test calls real AI APIs through a running backend.
    exclude: ["**/node_modules/**", "**/*.integration.test.js"],
  },
});
