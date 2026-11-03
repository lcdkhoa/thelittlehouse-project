import { expect, test, type Page } from "@playwright/test";

const FIXED_TIME = new Date("2026-11-03T09:00:00+07:00");

async function capturePage(
  page: Page,
  path: string,
  screenshotName: string,
  beforeScreenshot?: (page: Page) => Promise<void>,
) {
  await page.clock.setFixedTime(FIXED_TIME);
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);

  const expectedPath = new URL(path, "http://localhost").pathname;
  const actualPath = new URL(page.url()).pathname;
  if (actualPath !== expectedPath) {
    throw new Error(
      `Bị chuyển hướng sai trang: mong đợi "${expectedPath}" nhưng thực tế là "${actualPath}"`,
    );
  }

  if (beforeScreenshot) {
    await beforeScreenshot(page);
  }

  await expect(page).toHaveScreenshot(screenshotName, {
    mask: [page.locator("video")],
    fullPage: true,
  });
}

async function login(page: Page, email?: string, password?: string) {
  if (!email || !password) {
    throw new Error("Thiếu biến môi trường tài khoản đăng nhập (TEACHER_* hoặc STUDENT_*)");
  }
  await page.clock.setFixedTime(FIXED_TIME);
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500);
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("textbox", { name: /mật khẩu|password/i }).fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.waitForLoadState("networkidle");
}

test.describe("khách", () => {
  test("trang chủ /", async ({ page }) => {
    await capturePage(page, "/", "landing.png");
  });

  test("trang đăng nhập /login", async ({ page }) => {
    await capturePage(page, "/login", "login.png");
  });

  test("trang bảng giá /pricing", async ({ page }) => {
    await capturePage(page, "/pricing", "pricing.png");
  });
});

test.describe("giáo viên", () => {
  test.beforeEach(async ({ page }) => {
    const email = process.env.TEACHER_EMAIL;
    const password = process.env.TEACHER_PASSWORD;
    if (!email || !password) {
      throw new Error("Thiếu biến môi trường TEACHER_EMAIL hoặc TEACHER_PASSWORD");
    }
    await login(page, email, password);
  });

  test("trang tổng quan /teach", async ({ page }) => {
    await capturePage(page, "/teach", "teach.png");
  });

  test("trang lớp học /teach/classroom", async ({ page }) => {
    await capturePage(page, "/teach/classroom", "teach-classroom.png");
  });

  test("trang ngân hàng câu hỏi /teach/questions", async ({ page }) => {
    await capturePage(page, "/teach/questions", "teach-questions.png");
  });

  test("trang tài khoản /account", async ({ page }) => {
    await capturePage(page, "/account", "account.png");
  });
});

test.describe("học sinh", () => {
  test.beforeEach(async ({ page }) => {
    const email = process.env.STUDENT_EMAIL;
    const password = process.env.STUDENT_PASSWORD;
    if (!email || !password) {
      throw new Error("Thiếu biến môi trường STUDENT_EMAIL hoặc STUDENT_PASSWORD");
    }
    await login(page, email, password);
  });

  test("trang khoá học của tôi /my-learning", async ({ page }) => {
    await capturePage(page, "/my-learning", "my-learning.png");
  });

  test("trang danh mục khoá học /courses", async ({ page }) => {
    await capturePage(page, "/courses", "courses.png");
  });
});

test.describe("trình học", () => {
  test("trình học khoá qa-layout", async ({ page }) => {
    const playerUrl = process.env.LAYOUT_PLAYER_URL;
    if (!playerUrl) {
      throw new Error("Thiếu biến môi trường LAYOUT_PLAYER_URL");
    }
    await capturePage(page, playerUrl, "player.png", async (p) => {
      const guestChoice = p
        .getByRole("button", { name: /tư cách khách|as a guest/i })
        .or(p.getByRole("link", { name: /tư cách khách|as a guest/i }))
        .first();

      try {
        await guestChoice.waitFor({ state: "visible", timeout: 15_000 });
        await guestChoice.click();
        const nameInput = p.getByRole("textbox").first();
        if (await nameInput.isVisible({ timeout: 3_000 }).catch(() => false)) {
          await nameInput.fill("Visual Guest");
          await nameInput.press("Enter");
          const startBtn = p.getByRole("button", { name: /bắt đầu|start/i });
          if (await startBtn.isVisible({ timeout: 1_000 }).catch(() => false)) {
            await startBtn.click().catch(() => {});
          }
        }
        await guestChoice.waitFor({ state: "hidden" });
      } catch {
        // Không có cổng khách (đã có phiên hoặc link không phải ?share=)
      }

      await p.waitForLoadState("networkidle");
      await p.evaluate(() => document.fonts.ready);

      const finalPath = new URL(p.url()).pathname;
      if (!finalPath.endsWith("/learn")) {
        throw new Error(
          `Pathname cuối của trình học phải kết thúc bằng "/learn" nhưng thực tế là "${finalPath}"`,
        );
      }
    });
  });
});
