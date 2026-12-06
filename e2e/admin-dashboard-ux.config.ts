import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: ".", testMatch: "admin-dashboard-ux.spec.ts", workers: 1,
  timeout: 120_000, outputDir: "../test-results/admin-dashboard-ux", reporter: "list",
  use: { browserName: "chromium", channel: "msedge" },
});
