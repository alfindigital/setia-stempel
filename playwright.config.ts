import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  retries: 0,
  use: { ...devices["Pixel 5"], baseURL: "http://localhost:8788", viewport: { width: 360, height: 800 } },
  webServer: {
    command: "npm run build && npm run db:migrate:local && npx wrangler dev --port 8788",
    url: "http://localhost:8788/api/health",
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
