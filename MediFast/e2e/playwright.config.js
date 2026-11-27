// End-to-end tests: real API + real frontend + a separate database, with the external
// services (Razorpay, maps, email) replaced by the local fakes in backend/tests/fakeServices.js.
//
//   cd e2e && npm install && npx playwright install chromium && npm test
import { defineConfig, devices } from "@playwright/test";

const API_PORT = 5055;
const WEB_PORT = 5174;
export const E2E_DB = process.env.E2E_DATABASE_URL || "postgresql://postgres:password@localhost:5432/medifast_e2e";
const FAKE = "http://127.0.0.1:4599";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1, // the tests share one database
  timeout: 60000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  globalSetup: "./global-setup.js",
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    // Traces slow every test down; record one only when a failed test is retried (on CI).
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    ...(process.env.PW_CHROMIUM_PATH && { launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH } })
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "node src/server.js",
      cwd: "../backend",
      url: `http://localhost:${API_PORT}/api/health`,
      reuseExistingServer: false,
      env: {
        PORT: String(API_PORT),
        DATABASE_URL: E2E_DB,
        JWT_SECRET: "e2e_secret_that_is_long_enough_for_signing_tokens",
        CLIENT_URL: `http://localhost:${WEB_PORT}`,
        APP_URL: `http://localhost:${WEB_PORT}`,
        LOG_LEVEL: "warn",
        // The tests drive the same demo accounts far faster than any person would.
        AUTH_RATE_LIMIT: "1000",
        API_RATE_LIMIT: "10000",
        MAPS_SEARCH_URL: FAKE,
        MAPS_ROUTE_URL: FAKE,
        RAZORPAY_KEY_ID: "rzp_test_e2e",
        RAZORPAY_KEY_SECRET: "e2e_key_secret",
        RAZORPAY_API_URL: FAKE
      }
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      cwd: "../frontend",
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      env: { VITE_PROXY_TARGET: `http://localhost:${API_PORT}` }
    }
  ]
});
