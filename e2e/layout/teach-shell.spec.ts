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

test.describe("khung giáo viên", () => {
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

  const VIEWPORTS = [
    { width: 768, height: 900, name: "768px" },
    { width: 390, height: 844, name: "390px" },
  ] as const;

  for (const vp of VIEWPORTS) {
    test(`dải rail ở ${vp.name} không làm trang tràn ngang và không xuống dòng`, async () => {
      // 1. Đặt viewport và mở /teach, sau đó mở drawer điều hướng (dưới 900px rail ẩn trong drawer)
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await gotoAndConfirm(page, "/teach", /^\/teach$/);
      await page.getByRole("button", { name: "Mở menu điều hướng" }).click();
      await page
        .locator('.MuiDrawer-paper [data-testid="teach-rail"]')
        .waitFor({ state: "visible" });

      // 2. T3: assert avatar trong header có nhãn gói (PREM hoặc ULTRA hiển thị)
      const badge = page.locator("header .MuiBadge-badge", { hasText: /^(PREM|ULTRA)$/ });
      await expect(
        badge,
        "LAYOUT_TEACHER_* phải là tài khoản có gói premium/ultra, nếu không phép kiểm tràn ngang không bắt được lỗi",
      ).toBeVisible();

      // 3. Khẳng định app-scroll không tràn ngang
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

      // 4. T2: Khẳng định mọi mục trong rail (trong drawer) hiển thị đúng thứ tự và không mục nào xuống dòng
      const { itemHeights, visibleHrefs, labelLines } = await page.evaluate(() => {
        const links = Array.from(
          document.querySelectorAll<HTMLAnchorElement>(
            '.MuiDrawer-paper [data-testid="teach-rail"] a',
          ),
        );
        // Bỏ qua link logo (href="/") và link bị ẩn (height = 0)
        const visibleLinks = links.filter(
          (a) => a.getBoundingClientRect().height > 0 && a.getAttribute("href") !== "/",
        );
        return {
          itemHeights: visibleLinks.map((a) => Math.round(a.getBoundingClientRect().height)),
          visibleHrefs: visibleLinks.map((a) => a.getAttribute("href")),
          labelLines: visibleLinks.map((a) => {
            const span = a.querySelector("span");
            return span ? span.getClientRects().length : 0;
          }),
        };
      });

      // Kỳ vọng: 6 mục chính (teach-nav-items) + Thư viện + (Bảng giá nếu brand bật billing)
      const hasPricing = visibleHrefs.includes("/pricing");
      const expectedHrefs = [
        "/teach",
        "/teach/courses",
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
      for (const lines of labelLines) {
        expect(lines).toBe(1);
      }
    });
  }
});
