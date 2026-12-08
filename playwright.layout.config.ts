import { defineConfig, devices } from "@playwright/test";

/**
 * Cổng BẤT BIẾN LAYOUT (D-393) — tách hẳn khỏi `playwright.config.ts`.
 *
 * Vì sao phải là một suite riêng chạy trên trình duyệt thật: vitest chạy trên
 * jsdom, mà jsdom trả **0** cho mọi số đo layout. Câu hỏi quyết định của lớp lỗi
 * này — "phần tử nào THẬT SỰ cuộn?" — không có cách nào hỏi trong jsdom. D-392
 * là bằng chứng: 8240 test xanh trong khi trình phát hỏng hoàn toàn trên
 * production.
 *
 * Suite `e2e/` chính đang ngủ đông (chưa có DB test, `TEST_USERS` còn là chỗ
 * trống) nên cổng này KHÔNG nằm trong đó — nó phải chạy được ngay hôm nay.
 *
 * Chạy:
 *   npm run test:layout                                   # tự bật `next dev`
 *   PLAYWRIGHT_BASE_URL=https://ngoinhanho.com.vn npm run test:layout
 *
 * Trang học bài cần tài khoản học sinh đã ghi danh vào khoá (STUDENT_EMAIL / STUDENT_PASSWORD).
 * Đường dẫn player truyền qua biến môi trường `LAYOUT_PLAYER_URL` (mặc định `DEFAULT_PLAYER_PATH` ở e2e/layout/measure.ts, ghim `?lesson=` — D-468);
 * KHÔNG cắm cứng secret vào repo.
 */

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
const useExternalServer = Boolean(process.env.PLAYWRIGHT_BASE_URL);

export default defineConfig({
  testDir: "./e2e/layout",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: "list",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: "chromium",
      dependencies: ["setup"],
      testIgnore: /auth\.setup\.ts/,
      // Viewport phải khai SAU khi trải `devices` và ở ngay tầng project: `use`
      // của project đè `use` ở tầng trên, mà `devices["Desktop Chrome"]` mang
      // sẵn 1280×720. Khai ở tầng trên là bị nuốt — đã đo, ảnh chụp lúc lỗi ra
      // đúng 1280×720. Bất biến layout là các con số so với nhau nên kích thước
      // phải là hằng số đã biết, không phải mặc định của thư viện.
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: useExternalServer
    ? undefined
    : {
        command: "npm run dev",
        url: baseURL,
        reuseExistingServer: true,
        timeout: 180_000,
      },
});
