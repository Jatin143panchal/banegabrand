import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4187";

export default defineConfig({
  testDir: "./e2e",
  use: { baseURL, channel: process.env.PLAYWRIGHT_CHANNEL || undefined },
  webServer: {
    command: "node node_modules/vite/bin/vite.js --mode test --host 127.0.0.1 --port 4187 --strictPort",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    env: {
      VITE_SUPABASE_URL: "http://127.0.0.1:54321",
      VITE_SUPABASE_PUBLISHABLE_KEY: "local-browser-fixture",
    },
  },
});
