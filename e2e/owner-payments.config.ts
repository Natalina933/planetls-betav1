import { defineConfig } from "@playwright/test";
import base from "./traveler-stays-visual.config";

export default defineConfig({
  ...base, testMatch: "owner-payments.spec.ts", outputDir: "../test-results/owner-payments", timeout: 180_000,
  webServer: {
    ...base.webServer,
    command: "node node_modules/next/dist/bin/next dev --webpack --hostname 127.0.0.1 --port 3114",
    url: "http://127.0.0.1:3114/login", reuseExistingServer: false,
    env: {
      NEXT_DIST_DIR: "test-results/owner-payments-next", AUTH_SECRET: "owner-payments-fixture-secret",
      NEXTAUTH_SECRET: "owner-payments-fixture-secret", NEXTAUTH_URL: "http://127.0.0.1:3114",
      AUTH_URL: "http://127.0.0.1:3114", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54329",
      SUPABASE_URL: "http://127.0.0.1:54329", NEXT_PUBLIC_SUPABASE_ANON_KEY: "synthetic-anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "synthetic-service-key", WORKSPACE_QUICK_LOGIN_ENABLED: "false",
    },
  },
  use: { ...base.use, baseURL: "http://127.0.0.1:3114" },
});
