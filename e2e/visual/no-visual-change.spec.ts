import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

const FIXED_TIME = new Date("2026-11-03T09:00:00+07:00");

test.beforeAll(async () => {
  const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
  let res: Response;
  try {
    res = await fetch(new URL("/login", baseURL));
  } catch (err) {
    throw new Error(
      `server không chạy bản build hiện tại (không thể kết nối tới ${baseURL}/login: ${err})`,
    );
  }
  const html = await res.text();
  const cssMatches = [
    ...html.matchAll(/href=["'](\/_next\/static\/chunks\/[^"']+\.css)(?:\?[^"']*)?["']/g),
  ];
  if (cssMatches.length === 0) {
    throw new Error(
      "server không chạy bản build hiện tại (không tìm thấy file CSS chunk nào trong HTML của /login)",
    );
  }
  const uniqueHrefs = new Set(cssMatches.map((m) => m[1]));
  for (const href of uniqueHrefs) {
    const diskPath = join(process.cwd(), href.replace(/^\/_next\//, ".next/"));
    if (!existsSync(diskPath)) {
      throw new Error(`server không chạy bản build hiện tại: thiếu ${href} trên đĩa (${diskPath})`);
    }
  }
});

/**
 * App cuộn trong phần tử con (`ClientWrapper` [data-testid="app-scroll"]) thay vì
 * `document.documentElement`. Lệnh `toHaveScreenshot({ fullPage: true })` của Playwright
 * chỉ đo chiều cao của `document`, nên dừng ở đúng 900px và bỏ qua phần dưới nếp gấp.
 *
 * Để so sánh toàn bộ nội dung, ta tìm phần tử có `scrollHeight` lớn nhất (bao gồm cả
 * các rãnh cuộn nội bộ), nới viewport của page theo chiều cao đó (tối đa 8000px), chờ
 * layout ổn định rồi chụp.
 */
async function expandViewportToContent(page: Page) {
  const currentViewport = page.viewportSize();
  const width = currentViewport?.width ?? 1440;

  const contentHeight = await page.evaluate(() => {
    let maxHeight = document.documentElement.scrollHeight;
    const elements = document.querySelectorAll("*");
    for (const el of elements) {
      const htmlEl = el as HTMLElement;
      if (htmlEl.scrollHeight > htmlEl.clientHeight) {
        const cs = window.getComputedStyle(htmlEl);
        if (cs.overflowY === "auto" || cs.overflowY === "scroll") {
          if (htmlEl.scrollHeight > maxHeight) {
            maxHeight = htmlEl.scrollHeight;
          }
        }
      }
    }
    return Math.min(8000, maxHeight);
  });

  await page.setViewportSize({ width, height: contentHeight });
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
}

async function capturePage(
  page: Page,
  path: string,
  screenshotName: string,
  beforeScreenshot?: (page: Page) => Promise<void>,
  extraMasks?: (page: Page) => Locator[],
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

  // Chụp hết chiều cao nội dung: app cuộn trong ClientWrapper, không cuộn ở document
  await expandViewportToContent(page);

  // Che các vùng nhiễu giữa các lượt chụp không thuộc phần giao diện vừa sửa:
  // - video: nội dung media động
  // - header .MuiAvatar-root: avatar tài khoản góc trên phải trong header (x≈1380–1440, y≈0–60 desktop, lệch 4–5px, delta tới 16/255)
  // - [data-testid="momentum-panel"]: bảng Nhịp học của /my-learning desktop (lệch 4px, delta tới 6/255)
  const masks: Locator[] = [
    page.locator("video"),
    page.locator("header .MuiAvatar-root"),
    page.locator('[data-testid="momentum-panel"]'),
  ];
  if (extraMasks) {
    masks.push(...extraMasks(page));
  }

  await expect(page).toHaveScreenshot(screenshotName, {
    mask: masks,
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
  test.describe.configure({ mode: "serial" });

  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async ({ browser }, testInfo) => {
    const email = process.env.TEACHER_EMAIL;
    const password = process.env.TEACHER_PASSWORD;
    if (!email || !password) {
      throw new Error("Thiếu biến môi trường TEACHER_EMAIL hoặc TEACHER_PASSWORD");
    }
    const viewport = testInfo.project.use.viewport;
    context = await browser.newContext({ viewport: viewport ?? undefined });
    const loginPage = await context.newPage();
    await login(loginPage, email, password);
    await loginPage.close();
  });

  test.afterAll(async () => {
    await context?.close();
  });

  test.beforeEach(async () => {
    page = await context.newPage();
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test("trang tổng quan /teach", async () => {
    await capturePage(page, "/teach", "teach.png");
  });

  test("trang danh sách khoá /teach/courses", async () => {
    await capturePage(page, "/teach/courses", "teach-courses.png");
  });

  test("trang lớp học /teach/classroom", async () => {
    await capturePage(page, "/teach/classroom", "teach-classroom.png");
  });

  test("trang ngân hàng câu hỏi /teach/questions", async () => {
    await capturePage(page, "/teach/questions", "teach-questions.png");
  });

  test("trang tài khoản /account", async () => {
    await capturePage(page, "/account", "account.png", undefined, (p) => [
      p.getByText(/(đang hoạt động|active)\s+\d{1,2}:\d{2}/i),
    ]);
  });
});

test.describe("học sinh", () => {
  test.describe.configure({ mode: "serial" });

  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async ({ browser }, testInfo) => {
    const email = process.env.STUDENT_EMAIL;
    const password = process.env.STUDENT_PASSWORD;
    if (!email || !password) {
      throw new Error("Thiếu biến môi trường STUDENT_EMAIL hoặc STUDENT_PASSWORD");
    }
    const viewport = testInfo.project.use.viewport;
    context = await browser.newContext({ viewport: viewport ?? undefined });
    const loginPage = await context.newPage();
    await login(loginPage, email, password);
    await loginPage.close();
  });

  test.afterAll(async () => {
    await context?.close();
  });

  test.beforeEach(async () => {
    page = await context.newPage();
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test("trang khoá học của tôi /my-learning", async () => {
    await capturePage(page, "/my-learning", "my-learning.png");
  });

  test("trang danh mục khoá học /courses", async () => {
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
      const guestButton = p
        .getByRole("button", { name: /tư cách khách|as a guest|continue as guest/i })
        .or(p.getByRole("link", { name: /tư cách khách|as a guest|continue as guest/i }))
        .first();

      const appeared = await guestButton
        .waitFor({ state: "visible", timeout: 5000 })
        .then(() => true)
        .catch(() => false);

      if (appeared) {
        await guestButton.click();
        const nameInput = p.getByRole("textbox").first();
        if (await nameInput.isVisible({ timeout: 3000 }).catch(() => false)) {
          await nameInput.fill("Visual Guest");
          await nameInput.press("Enter");
          const startBtn = p.getByRole("button", { name: /bắt đầu|start/i }).first();
          if (await startBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
            await startBtn.click().catch(() => {});
          }
        }

        const heading = p.getByText(/bạn muốn học thế nào|how would you like to learn/i).first();
        await expect(heading).toBeHidden({ timeout: 10_000 });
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
