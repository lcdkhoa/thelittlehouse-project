import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { gotoAndConfirm, measure, scrollables, viewportHeight } from "./measure";

/**
 * Bất biến của KHUNG GIÁO VIÊN (TeachShell) — D-393, D-433.
 *
 * Luật của bề mặt này: **rail giáo viên đứng yên khi cuộn, app-scroll là rãnh cuộn duy nhất.**
 * Rail dùng `position: sticky; top: 0; height: 100dvh` trong `app-scroll`, không bị phá vỡ
 * bởi bất kỳ thuộc tính overflow nào từ tổ tiên.
 *
 * Đòi hỏi tài khoản giáo viên qua biến môi trường:
 *   TEACHER_EMAIL / TEACHER_PASSWORD
 * Thiếu biến môi trường => THROW (test đỏ), tuyệt đối KHÔNG skip (D-393).
 */
async function loginTeacher(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1000);
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("textbox", { name: /mật khẩu|password/i }).fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.waitForLoadState("networkidle");
}

test.describe("khung giáo viên", () => {
  test.describe.configure({ mode: "serial" });

  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async ({ browser }, testInfo) => {
    const email = process.env.TEACHER_EMAIL;
    const password = process.env.TEACHER_PASSWORD;
    if (!email || !password) {
      throw new Error(
        "Thiếu biến môi trường TEACHER_EMAIL hoặc TEACHER_PASSWORD. BẮT BUỘC để kiểm chứng bất biến layout khung giáo viên (D-393).",
      );
    }
    const viewport = testInfo.project.use.viewport;
    context = await browser.newContext({ viewport: viewport ?? undefined });
    const loginPage = await context.newPage();
    await loginTeacher(loginPage, email, password);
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

  test("rail giáo viên đứng yên khi cuộn và app-scroll là rãnh cuộn duy nhất", async () => {
    // 1. Mở /teach/questions (trang danh sách câu hỏi dài hơn màn hình)
    await gotoAndConfirm(page, "/teach/questions", /^\/teach\/questions/);
    await page.waitForLoadState("networkidle");
    await page.locator('[data-testid="teach-rail"]').waitFor({ state: "visible" });

    // Chờ trang tải đủ nội dung để dài hơn màn hình và cuộn được
    await page
      .waitForFunction(
        () => {
          const el = document.querySelector("[data-testid='app-scroll']") as HTMLElement | null;
          return !!el && el.scrollHeight > el.clientHeight + 800;
        },
        undefined,
        { timeout: 15_000 },
      )
      .catch(() => {
        throw new Error(
          "Trang /teach/questions không dài hơn màn hình ít nhất 800px. Cần đủ câu hỏi để kiểm chứng hành vi cuộn.",
        );
      });

    // 2. Khẳng định app-scroll là rãnh cuộn duy nhất
    const scrollableIds = (await scrollables(page)).map((s) => s.id);
    expect(scrollableIds).toEqual(["app-scroll"]);

    // 3. Đo aside trước khi cuộn
    const asideBefore = await measure(page, '[data-testid="teach-rail"]');
    const vh = await viewportHeight(page);

    // 4. Cuộn app-scroll 800px
    await page.evaluate(() => {
      const el = document.querySelector("[data-testid='app-scroll']");
      if (el) el.scrollTop = 800;
    });
    await page.waitForFunction(
      () => {
        const el = document.querySelector("[data-testid='app-scroll']");
        return el ? el.scrollTop >= 800 : false;
      },
      undefined,
      { timeout: 5000 },
    );

    // 5. Khẳng định rail đứng yên và không tràn quá chiều cao viewport
    const asideAfter = await measure(page, '[data-testid="teach-rail"]');
    expect(asideAfter.top).toBe(asideBefore.top);
    expect(asideAfter.bottom).toBeLessThanOrEqual(vh);
  });

  test("dải rail ở 768px không làm trang tràn ngang", async () => {
    // 1. Đặt viewport 768x900 và mở /teach
    await page.setViewportSize({ width: 768, height: 900 });
    await gotoAndConfirm(page, "/teach", /^\/teach$/);
    await page.locator('[data-testid="teach-rail"]').waitFor({ state: "visible" });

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

    // 3. Khẳng định mọi mục trong rail đang hiển thị cao bằng nhau (không mục nào xuống dòng)
    const { itemHeights, visibleHrefs } = await page.evaluate(() => {
      const links = Array.from(
        document.querySelectorAll<HTMLAnchorElement>('[data-testid="teach-rail"] a'),
      );
      // Bỏ qua link logo bị ẩn (display: none ở xs/sm nên height = 0)
      const visibleLinks = links.filter((a) => a.getBoundingClientRect().height > 0);
      return {
        itemHeights: visibleLinks.map((a) => Math.round(a.getBoundingClientRect().height)),
        visibleHrefs: visibleLinks.map((a) => a.getAttribute("href")),
      };
    });

    // Kỳ vọng: 5 mục chính (teach-nav-items) + Thư viện + (Bảng giá nếu brand bật billing)
    const hasPricing = visibleHrefs.includes("/pricing");
    const expectedHrefs = [
      "/teach",
      "/teach/classroom",
      "/teach/questions",
      "/teach/multimedia",
      "/teach/usage",
      "/courses",
      ...(hasPricing ? ["/pricing"] : []),
    ];
    expect(visibleHrefs).toEqual(expectedHrefs);
    expect(itemHeights.length).toBe(expectedHrefs.length);
    const firstHeight = itemHeights[0];
    expect(firstHeight).toBeGreaterThan(0);
    for (const h of itemHeights) {
      expect(h).toBe(firstHeight);
    }
  });

  test("dải rail ở 390px không làm trang tràn ngang", async () => {
    // 1. Đặt viewport 390x844 (mobile) và mở /teach
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoAndConfirm(page, "/teach", /^\/teach$/);
    await page.locator('[data-testid="teach-rail"]').waitFor({ state: "visible" });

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

    // 3. Khẳng định mọi mục trong rail đang hiển thị cao bằng nhau (không mục nào xuống dòng)
    const { itemHeights, visibleHrefs } = await page.evaluate(() => {
      const links = Array.from(
        document.querySelectorAll<HTMLAnchorElement>('[data-testid="teach-rail"] a'),
      );
      // Bỏ qua link logo bị ẩn (display: none ở xs/sm nên height = 0)
      const visibleLinks = links.filter((a) => a.getBoundingClientRect().height > 0);
      return {
        itemHeights: visibleLinks.map((a) => Math.round(a.getBoundingClientRect().height)),
        visibleHrefs: visibleLinks.map((a) => a.getAttribute("href")),
      };
    });

    // Kỳ vọng: 5 mục chính (teach-nav-items) + Thư viện + (Bảng giá nếu brand bật billing)
    const hasPricing = visibleHrefs.includes("/pricing");
    const expectedHrefs = [
      "/teach",
      "/teach/classroom",
      "/teach/questions",
      "/teach/multimedia",
      "/teach/usage",
      "/courses",
      ...(hasPricing ? ["/pricing"] : []),
    ];
    expect(visibleHrefs).toEqual(expectedHrefs);
    expect(itemHeights.length).toBe(expectedHrefs.length);
    const firstHeight = itemHeights[0];
    expect(firstHeight).toBeGreaterThan(0);
    for (const h of itemHeights) {
      expect(h).toBe(firstHeight);
    }
  });
});
