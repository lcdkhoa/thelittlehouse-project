import { expect, test } from "@playwright/test";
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
test.describe("khung giáo viên", () => {
  test("rail giáo viên đứng yên khi cuộn và app-scroll là rãnh cuộn duy nhất", async ({ page }) => {
    const email = process.env.TEACHER_EMAIL;
    const password = process.env.TEACHER_PASSWORD;
    if (!email || !password) {
      throw new Error(
        "Thiếu biến môi trường TEACHER_EMAIL hoặc TEACHER_PASSWORD. BẮT BUỘC để kiểm chứng bất biến layout khung giáo viên (D-393).",
      );
    }

    // 1. Đăng nhập một lần
    await page.goto("/login");
    await page.waitForLoadState("networkidle");
    await page.getByRole("textbox", { name: "Email" }).fill(email);
    await page.getByRole("textbox", { name: /mật khẩu|password/i }).fill(password);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((url) => !url.pathname.startsWith("/login"));
    await page.waitForLoadState("networkidle");

    // 2. Mở /teach/questions (trang danh sách câu hỏi dài hơn màn hình)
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

    // 3. Khẳng định app-scroll là rãnh cuộn duy nhất
    const scrollableIds = (await scrollables(page)).map((s) => s.id);
    expect(scrollableIds).toEqual(["app-scroll"]);

    // 4. Đo aside trước khi cuộn
    const asideBefore = await measure(page, '[data-testid="teach-rail"]');
    const vh = await viewportHeight(page);

    // 5. Cuộn app-scroll 800px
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

    // 6. Khẳng định rail đứng yên và không tràn quá chiều cao viewport
    const asideAfter = await measure(page, '[data-testid="teach-rail"]');
    expect(asideAfter.top).toBe(asideBefore.top);
    expect(asideAfter.bottom).toBeLessThanOrEqual(vh);
  });
});
