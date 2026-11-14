import { expect, test } from "@playwright/test";
import {
  APP_SCROLL,
  assertShareLinkStillValid,
  measure,
  passGuestGateIfPresent,
  scrollables,
  viewportHeight,
} from "./measure";

/**
 * Bất biến của TRANG HỌC BÀI — D-393, sinh ra từ D-392.
 *
 * Luật của bề mặt này: **vỏ app không cuộn, ruột bài cuộn.** Mọi thứ khác của
 * trình phát treo trên đúng một câu đó — cây chương đứng yên, tiêu đề bài ghim
 * (D-242), thanh Bài trước/Bài tiếp ghim (D-244), nút về-đầu-trang (D-244), và
 * bài mới mở ở đầu chứ không ở giữa chừng.
 *
 * Cần `LAYOUT_PLAYER_URL` — một link `?share=` để vào trình phát KHÔNG cần tài
 * khoản. Không cắm cứng vào repo: token mở quyền xem một khoá riêng tư.
 */
const PLAYER_URL = process.env.LAYOUT_PLAYER_URL;

test.describe("trang học bài", () => {
  test.skip(
    !PLAYER_URL,
    "Thiếu LAYOUT_PLAYER_URL — BỎ QUA toàn bộ bất biến trình phát. Đây KHÔNG phải là 'đã kiểm và đạt'. " +
      "Đặt biến trỏ tới một link chia sẻ, ví dụ: LAYOUT_PLAYER_URL='/courses/<slug>/learn?share=<token>'",
  );

  test.beforeEach(async ({ page }) => {
    await page.goto(PLAYER_URL!, { waitUntil: "domcontentloaded" });
    await assertShareLinkStillValid(page);
    await passGuestGateIfPresent(page);
    await page.locator("[data-testid='lesson-scroll']").waitFor({ state: "visible" });
    // Bài phải DÀI hơn khung đọc thì phép đo "cái gì cuộn" mới có nghĩa; bài
    // ngắn làm mọi assert dưới đây thành xanh rỗng.
    //
    // Phải CHỜ, không được chụp một khoảnh khắc: `ContentImage` dựng ảnh bằng
    // `width:100%; height:auto` — không giữ chỗ theo tỉ lệ — nên ruột bài phình
    // dần khi ảnh tải xong. Đo sớm một nhịp là đọc được `632 === 632` rồi kết
    // luận sai (đã cắn: 1/4 test đỏ ngẫu nhiên vì đúng chuyện này).
    await page
      .waitForFunction(
        () => {
          const el = document.querySelector("[data-testid='lesson-scroll']") as HTMLElement | null;
          return !!el && el.scrollHeight > el.clientHeight + 100;
        },
        undefined,
        { timeout: 25_000 },
      )
      .catch(() => {
        throw new Error(
          "Sau 25s, bài ở LAYOUT_PLAYER_URL vẫn không dài hơn khung đọc. Trỏ biến sang một " +
            "bài DÀI (nhiều đoạn/ảnh) — nếu không cổng này không chứng minh được gì.",
        );
      });
  });

  test("vỏ app KHÔNG cuộn — trình phát tự quản chiều cao", async ({ page }) => {
    // Đây là câu chốt của D-392. Hỏng thì vỏ app cuộn và kéo theo TẤT CẢ:
    // đo được trên production 16/08 là 720/3930.
    const shell = await measure(page, APP_SCROLL);
    expect(shell.scrollHeight).toBeLessThanOrEqual(shell.clientHeight + 2);
  });

  test("ruột bài là thứ cuộn, và nó không cao quá màn hình", async ({ page }) => {
    const body = await measure(page, "[data-testid='lesson-scroll']");
    const vh = await viewportHeight(page);
    expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
    expect(body.clientHeight).toBeLessThanOrEqual(vh);
    // Ruột bài phải nằm trong danh sách phần tử cuộn được; vỏ app thì không.
    const ids = (await scrollables(page)).map((s) => s.id);
    expect(ids).toContain("lesson-scroll");
    expect(ids).not.toContain("app-scroll");
  });

  test("cây chương và hai thanh ghim đứng yên khi cuộn ruột bài", async ({ page }) => {
    const railBefore = await measure(page, "nav");
    const bodyBefore = await measure(page, "[data-testid='lesson-scroll']");

    await page.mouse.move(900, 500);
    for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 600);
    await page.waitForFunction(
      () =>
        (
          (document.querySelector("[data-testid='lesson-scroll']") as HTMLElement) ?? {
            scrollTop: 0,
          }
        ).scrollTop > 400,
    );

    expect((await measure(page, "nav")).top).toBe(railBefore.top);
    // Khung ruột bài cũng không được xê dịch — chỉ NỘI DUNG bên trong nó chạy.
    expect((await measure(page, "[data-testid='lesson-scroll']")).top).toBe(bodyBefore.top);

    // Thanh Bài trước/Bài tiếp ghim ở đáy thẻ bài (D-244): sau khi cuộn nó vẫn
    // phải NẰM TRONG màn hình. Đây là thứ D-392 làm mất — nó trôi lên trên.
    const next = await measure(page, "a[href*='lesson=']:last-of-type");
    expect(next.bottom).toBeLessThanOrEqual(await viewportHeight(page));
    expect(next.top).toBeGreaterThanOrEqual(0);
  });

  test("bấm Bài tiếp thì bài mới mở ở ĐẦU bài", async ({ page }) => {
    await page.mouse.move(900, 500);
    for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 600);
    await page.waitForFunction(
      () =>
        (
          (document.querySelector("[data-testid='lesson-scroll']") as HTMLElement) ?? {
            scrollTop: 0,
          }
        ).scrollTop > 400,
    );

    const before = await page.getByRole("heading", { level: 1 }).textContent();
    await page
      .getByRole("link", { name: /bài tiếp|next/i })
      .first()
      .click();
    await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(before ?? "");

    expect((await measure(page, "[data-testid='lesson-scroll']")).scrollTop).toBe(0);
    expect((await measure(page, APP_SCROLL)).scrollTop).toBe(0);
  });
});
