import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".", testMatch: "artisan-planning.spec.ts", workers: 1, timeout: 240_000,
  expect: { timeout: 45_000 }, outputDir: "../.next-dev-cloud/artisan-01/playwright", reporter: "list",
  use: { baseURL: "http://127.0.0.1:3118", channel: "msedge", timezoneId: "Europe/Paris", viewport: { width: 1440, height: 1000 }, trace: "off", screenshot: "off", video: "off" },
  webServer: { cwd: "..", command: "node scripts/run-dev.mjs --port 3118 --isolated", url: "http://127.0.0.1:3118/login", reuseExistingServer: true, timeout: 120_000 },
});
