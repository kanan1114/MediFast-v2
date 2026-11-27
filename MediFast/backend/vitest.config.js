import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: ["./tests/globalSetup.js"],
    // All files share one test database, so run them one at a time.
    fileParallelism: false,
    testTimeout: 15000,
    env: {
      NODE_ENV: "test",
      DATABASE_URL: process.env.TEST_DATABASE_URL || "postgresql://postgres:password@localhost:5432/medifast_test",
      JWT_SECRET: "test_secret_that_is_long_enough_for_jwt_signing",
      AUTH_RATE_LIMIT: "1000",
      APP_URL: "http://localhost:5173",
      // External services point at the local fake in tests/fakeServices.js.
      PUSHER_APP_ID: "1", PUSHER_KEY: "testkey", PUSHER_SECRET: "testsecret", PUSHER_CLUSTER: "ap2",
      PUSHER_HOST: "127.0.0.1", PUSHER_PORT: "4599", PUSHER_USE_TLS: "false",
      RESEND_API_KEY: "re_test", RESEND_API_URL: "http://127.0.0.1:4599",
      MAPS_SEARCH_URL: "http://127.0.0.1:4599", MAPS_ROUTE_URL: "http://127.0.0.1:4599",
      RAZORPAY_KEY_ID: "rzp_test_fake", RAZORPAY_KEY_SECRET: "fake_key_secret",
      RAZORPAY_WEBHOOK_SECRET: "fake_webhook_secret", RAZORPAY_API_URL: "http://127.0.0.1:4599",
      CRON_SECRET: "cron_test_secret"
    }
  }
});
