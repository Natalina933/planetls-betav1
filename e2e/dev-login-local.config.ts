import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "dev-login-local.recipe.ts",
  outputDir: "../test-results/dev-login-02",
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3102",
    channel: "msedge",
    trace: "off", screenshot: "off", video: "off",
  },
});
