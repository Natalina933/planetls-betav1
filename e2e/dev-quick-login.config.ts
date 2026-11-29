import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "dev-quick-login.spec.ts",
  workers: 1,
  timeout: 120_000,
  use: {
    baseURL: "http://127.0.0.1:3119",
    channel: "msedge",
    trace: "off", screenshot: "off", video: "off",
  },
  webServer: {
    cwd: "..",
    command: "node scripts/run-dev.mjs --port 3119 --isolated",
    url: "http://127.0.0.1:3119/login",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
