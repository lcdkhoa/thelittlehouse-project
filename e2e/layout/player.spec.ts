import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  APP_SCROLL,
  DEFAULT_PLAYER_PATH,
  loginStudent,
  measure,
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
 * Đòi hỏi tài khoản học sinh qua biến môi trường:
 *   STUDENT_EMAIL / STUDENT_PASSWORD
 * Thiếu biến môi trường => THROW (test đỏ), tuyệt đối KHÔNG skip (D-393).
 *
 * `LAYOUT_PLAYER_URL` ghi đè đường dẫn trình phát (mặc định `DEFAULT_PLAYER_PATH` trong measure.ts — ghim `?lesson=`, D-468).
 */
const PLAYER_URL = process.env.LAYOUT_PLAYER_URL ?? DEFAULT_PLAYER_PATH;

test.describe("trang học bài", () => {
  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async ({ browser }, testInfo) => {
    const email = process.env.STUDENT_EMAIL;
    const password = process.env.STUDENT_PASSWORD;
    if (!email || !password) {
      throw new Error(
        "Thiếu biến môi trường STUDENT_EMAIL hoặc STUDENT_PASSWORD. BẮT BUỘC để kiểm chứng bất biến layout trình phát (D-393).",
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
    await page.goto(PLAYER_URL, { waitUntil: "domcontentloaded" });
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

  test.afterEach(async () => {
    await page?.close();
  });

  test("vỏ app KHÔNG cuộn — trình phát tự quản chiều cao", async () => {
    // Đây là câu chốt của D-392. Hỏng thì vỏ app cuộn và kéo theo TẤT CẢ:
    // đo được trên production 16/08 là 720/3930.
    const shell = await measure(page, APP_SCROLL);
    expect(shell.scrollHeight).toBeLessThanOrEqual(shell.clientHeight + 2);
  });

  test("ruột bài là thứ cuộn, và nó không cao quá màn hình", async () => {
    const body = await measure(page, "[data-testid='lesson-scroll']");
    const vh = await viewportHeight(page);
    expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
    expect(body.clientHeight).toBeLessThanOrEqual(vh);
    // Ruột bài phải nằm trong danh sách phần tử cuộn được; vỏ app thì không.
    const ids = (await scrollables(page)).map((s) => s.id);
    expect(ids).toContain("lesson-scroll");
    expect(ids).not.toContain("app-scroll");
  });

  test("cây chương và hai thanh ghim đứng yên khi cuộn ruột bài", async () => {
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

  test("bấm Bài tiếp thì bài mới mở ở ĐẦU bài", async () => {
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
