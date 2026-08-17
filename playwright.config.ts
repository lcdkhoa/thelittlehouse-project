import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright E2E config for the course platform.
 *
 * `webServer` boots the app before the suite. During the "Mock DB" phase (see
 * docs/testing-strategy.md) only DB-free smoke specs run green; flows that need
 * seeded data are marked `test.fixme` until a test database is wired up. Point
 * `PLAYWRIGHT_BASE_URL` at a running preview/staging deployment to run against
 * that instead of a local server.
 */

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
const useExternalServer = Boolean(process.env.PLAYWRIGHT_BASE_URL);

export default defineConfig({
  testDir: "./e2e",
  // Cổng bất biến layout có config riêng (`playwright.layout.config.ts`,
  // D-393): viewport cố định, chạy tuần tự, và chạy được ngay hôm nay — trong
  // khi suite này còn chờ DB test. Để chung thì nó thừa hưởng cấu hình sai.
  testIgnore: "layout/**",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["html", { open: "never" }], ["list"]] : "list",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    // Enable more browsers once the suite is stable:
    // { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    // { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: useExternalServer
    ? undefined
    : {
        // `dev` is fastest for iteration; switch to `build && start` for a
        // production-parity run in CI once a test DB is available.
        command: "npm run dev",
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
