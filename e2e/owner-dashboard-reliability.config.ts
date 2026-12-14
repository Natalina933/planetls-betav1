import { defineConfig } from "@playwright/test";
import base from "./owner-dashboard-visual.config";

export default defineConfig({
  ...base,
  testMatch: "owner-dashboard-reliability.spec.ts",
  outputDir: "../test-results/owner-reliability",
  webServer: {
    ...base.webServer,
    command: "node --preserve-symlinks --preserve-symlinks-main node_modules/next/dist/bin/next dev --webpack --hostname 127.0.0.1 --port 3105",
    env: {
      NEXT_DIST_DIR: "test-results/owner-reliability-next",
      NEXTAUTH_SECRET: "planetls-owner-visual-fixture-secret",
      AUTH_SECRET: "planetls-owner-visual-fixture-secret",
      NEXTAUTH_URL: "http://127.0.0.1:3105",
    },
  },
});
