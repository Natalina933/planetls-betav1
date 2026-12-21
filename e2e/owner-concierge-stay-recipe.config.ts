import { defineConfig } from "@playwright/test";
import { buildReadonlyE2EEnv } from "../scripts/readonly-e2e-env.mjs";

export default defineConfig({
  testDir: ".", testMatch: "owner-concierge-stay-recipe.spec.ts",
  workers: 1, retries: 0, timeout: 600_000, expect: { timeout: 20_000 },
  outputDir: "../test-results/owner-concierge-stay-recipe", reporter: "list",
  use: { baseURL: "http://127.0.0.1:3109", browserName: "chromium", channel: "msedge", serviceWorkers: "block", actionTimeout: 45_000, navigationTimeout: 180_000, screenshot: "only-on-failure", trace: "retain-on-failure" },
  webServer: {
    cwd: process.cwd(),
    command: "node node_modules/next/dist/bin/next dev --webpack --hostname 127.0.0.1 --port 3109",
    wait: { stdout: /Ready in/ }, reuseExistingServer: false, timeout: 180_000,
    env: { ...buildReadonlyE2EEnv(), NEXT_DIST_DIR: "test-results/owner-concierge-stay-recipe-next" },
  },
});
