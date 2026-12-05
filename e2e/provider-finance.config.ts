import { defineConfig } from "@playwright/test";
import base from "./traveler-stays-visual.config";

export default defineConfig({
  ...base, testMatch: "provider-finance.spec.ts", outputDir: "../test-results/provider-finance",
  webServer: {
    ...base.webServer,
    command: "node node_modules/next/dist/bin/next dev --webpack --hostname 127.0.0.1 --port 3116",
    url: "http://127.0.0.1:3116/login", reuseExistingServer: false,
    env: {
      NEXT_DIST_DIR: "test-results/provider-finance-next", AUTH_SECRET: "provider-finance-fixture-secret",
      NEXTAUTH_SECRET: "provider-finance-fixture-secret", NEXTAUTH_URL: "http://127.0.0.1:3116",
      AUTH_URL: "http://127.0.0.1:3116", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54329",
      SUPABASE_URL: "http://127.0.0.1:54329", NEXT_PUBLIC_SUPABASE_ANON_KEY: "synthetic-anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "synthetic-service-key", WORKSPACE_QUICK_LOGIN_ENABLED: "false",
    },
  },
  use: { ...base.use, baseURL: "http://127.0.0.1:3116" },
});
