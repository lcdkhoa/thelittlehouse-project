import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { gotoAndConfirm } from "./measure";

/**
 * Bất biến của KHUNG HỌC SINH (LearnShell) — D-433.
 *
 * Luật của bề mặt này:
 * - Trên mobile (390×844), app-scroll là rãnh cuộn duy nhất và không bị tràn ngang.
 * - Đầu vùng nội dung có dải chip ngang 4 mục góc học tập, mỗi nhãn một dòng,
 *   cuộn ngang được và khi cuộn hết sang phải thì chip cuối nằm trọn trong dải.
 * - Thanh tab đáy (data-tabbar) có đúng 4 mục.
 *
 * Đòi hỏi tài khoản học sinh qua biến môi trường:
 *   STUDENT_EMAIL / STUDENT_PASSWORD
 * Thiếu biến môi trường => THROW (test đỏ), tuyệt đối KHÔNG skip (D-393).
 */
async function loginStudent(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  const emailInput = page.getByRole("textbox", { name: "Email" });
  await emailInput.waitFor({ state: "visible" });
  await expect(emailInput).toBeEditable();
  await emailInput.fill(email);

  const passwordInput = page.getByRole("textbox", { name: /mật khẩu|password/i });
  await expect(passwordInput).toBeEditable();
  await passwordInput.fill(password);

  const submitButton = page.locator('button[type="submit"]');
  await expect(submitButton).toBeEnabled();
  await submitButton.click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.waitForLoadState("networkidle");
}

test.describe("khung học sinh", () => {
  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async ({ browser }, testInfo) => {
    const email = process.env.STUDENT_EMAIL;
    const password = process.env.STUDENT_PASSWORD;
    if (!email || !password) {
      throw new Error(
        "Thiếu biến môi trường STUDENT_EMAIL hoặc STUDENT_PASSWORD. BẮT BUỘC để kiểm chứng bất biến layout khung học sinh (D-433).",
      );
    }
    const viewport = testInfo.project.use.viewport;
    context = await browser.newContext({ viewport: viewport ?? undefined });
    const loginPage = await context.newPage();
    await loginStudent(loginPage, email, password);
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

  test("trang /my-learning ở 390px không tràn ngang, dải chip cuộn được và tab đáy đủ 4 mục", async () => {
    // 1. Đặt viewport 390x844 (mobile) và mở /my-learning
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoAndConfirm(page, "/my-learning", /^\/my-learning$/);
    await page.locator('[data-testid="learn-mobile-chips"]').waitFor({ state: "visible" });

    // 2. Khẳng định app-scroll không tràn ngang
    const metrics = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="app-scroll"]') as HTMLElement | null;
      if (!el) throw new Error("Không tìm thấy [data-testid='app-scroll']");
      return {
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      };
    });
    expect(
      metrics.scrollWidth,
      `app-scroll tràn ngang: scrollWidth=${metrics.scrollWidth} > clientWidth=${metrics.clientWidth}`,
    ).toBeLessThanOrEqual(metrics.clientWidth);

    // 3. Khẳng định dải chip có đúng 4 mục theo thứ tự, mỗi nhãn một dòng và cuộn ngang được
    const chipsData = await page.evaluate(() => {
      const container = document.querySelector('[data-testid="learn-mobile-chips"]');
      if (!container) throw new Error("Không tìm thấy [data-testid='learn-mobile-chips']");
      const links = Array.from(container.querySelectorAll<HTMLAnchorElement>("a"));
      return {
        hrefs: links.map((a) => a.getAttribute("href")),
        labelLines: links.map((a) => {
          const span = a.querySelector("span");
          return span ? span.getClientRects().length : 0;
        }),
        scrollWidth: container.scrollWidth,
        clientWidth: container.clientWidth,
      };
    });

    expect(chipsData.hrefs).toEqual([
      "/my-learning",
      "/my-learning/schedule",
      "/my-learning/notes",
      "/my-learning/certificates",
    ]);

    for (const lines of chipsData.labelLines) {
      expect(lines).toBe(1);
    }

    expect(chipsData.scrollWidth).toBeGreaterThanOrEqual(chipsData.clientWidth);

    // 4. Cuộn hết sang phải thì chip cuối nằm trọn trong dải
    const isLastChipFullyVisible = await page.evaluate(() => {
      const container = document.querySelector(
        '[data-testid="learn-mobile-chips"]',
      ) as HTMLElement | null;
      if (!container) return false;
      container.scrollLeft = container.scrollWidth;
      const links = Array.from(container.querySelectorAll<HTMLAnchorElement>("a"));
      const last = links[links.length - 1];
      if (!last) return false;
      const cRect = container.getBoundingClientRect();
      const lRect = last.getBoundingClientRect();
      return lRect.right <= cRect.right + 1 && lRect.left >= cRect.left - 1;
    });
    expect(isLastChipFullyVisible).toBe(true);

    // 5. Thanh tab đáy có đúng 4 mục
    const tabbarCount = await page.evaluate(() => {
      const tabbar = document.querySelector("[data-tabbar]");
      return tabbar ? tabbar.querySelectorAll("a").length : 0;
    });
    expect(tabbarCount).toBe(4);
  });

  test("trang /my-learning ở 1440px hiển thị learn-rail với đủ 4 mục + /courses", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoAndConfirm(page, "/my-learning", /^\/my-learning$/);
    await page.locator('[data-testid="learn-rail"]').waitFor({ state: "visible" });

    const hrefs = await page.evaluate(() => {
      const links = Array.from(
        document.querySelectorAll<HTMLAnchorElement>('[data-testid="learn-rail"] a'),
      );
      return links
        .filter((a) => a.getBoundingClientRect().height > 0 && a.getAttribute("href") !== "/")
        .map((a) => a.getAttribute("href"));
    });

    expect(hrefs).toEqual([
      "/my-learning",
      "/my-learning/schedule",
      "/my-learning/notes",
      "/my-learning/certificates",
      "/courses",
    ]);
  });
});
