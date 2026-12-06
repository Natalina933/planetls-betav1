import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: ".", testMatch: ["daily-pilot.spec.ts", "daily-planning.spec.ts"], workers: 1,
  outputDir: "../test-results/daily-pilot", reporter: "list",
  use: { browserName: "chromium", channel: "msedge" },
});
