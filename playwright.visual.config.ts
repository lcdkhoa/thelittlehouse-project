import { config as loadEnv } from "dotenv";
import { defineConfig, devices } from "@playwright/test";

// Nạp .env.local để lấy PLAYWRIGHT_BASE_URL và các biến tài khoản test mà không in giá trị.
loadEnv({ path: ".env.local", quiet: true });

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e/visual",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: "list",
  timeout: 90_000,
  snapshotPathTemplate: ".superpowers/visual-baseline/{projectName}/{arg}{ext}",
  expect: {
    timeout: 15_000,
    toHaveScreenshot: {
      maxDiffPixels: 0,
      // Ngưỡng 0.01: khử nhiễu răng cưa tối đa 1/255 ở mép bo tròn giữa hai lần build
      // (đo 2026-11-03, đối chứng 521cc895). Không dùng mặc định 0.2 vì làm lọt thay đổi màu nhỏ.
      threshold: 0.01,
      animations: "disabled",
      caret: "hide",
    },
  },
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop",
      // Viewport phải khai SAU khi trải `devices` và ở ngay tầng project: `use`
      // của project đè `use` ở tầng trên, mà `devices["Desktop Chrome"]` mang
      // sẵn 1280×720. Khai ở tầng trên là bị nuốt (D-393).
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "mobile",
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } },
    },
  ],
});
