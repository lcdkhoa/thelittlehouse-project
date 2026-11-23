import { expect, type Page } from "@playwright/test";

/**
 * Dụng cụ đo dùng chung cho cổng bất biến layout (D-393).
 *
 * Mọi hàm ở đây trả về **số đo thật của trình duyệt**. Không hàm nào suy diễn,
 * và không hàm nào được im lặng bỏ qua: một bề mặt không đo được phải làm test
 * ĐỎ hoặc skip có in lý do — "xanh vì không kiểm gì cả" đúng là lớp lỗi mà cổng
 * này sinh ra để chặn.
 */

/**
 * Đường dẫn mặc định của trình học bài, dùng cho cổng layout và visual test.
 *
 * Đường dẫn ghim `?lesson=` vì nếu thiếu, trình học sẽ mở theo
 * `Enrollment.lastLessonId`: ngày 2026-11-23, một lần kiểm tra tay bằng tài khoản
 * STUDENT_* trên một bài video ngắn đã khiến 4 test player ĐỎ oan
 * ("không dài hơn khung đọc") (D-468).
 *
 * `LAYOUT_PLAYER_URL` vẫn ghi đè được đường dẫn này; nếu khoá qa-layout bị tạo
 * lại từ đầu thì phải cập nhật id (seed sẽ in ra đường dẫn player mới).
 */
export const DEFAULT_PLAYER_PATH = "/courses/qa-layout/learn?lesson=cmsvy3rc70003d8kdudgljno7";

/** Rãnh cuộn của vỏ app (`ClientWrapper`). */
export const APP_SCROLL = "[data-testid='app-scroll']";

export type BoxMetrics = {
  clientHeight: number;
  scrollHeight: number;
  scrollTop: number;
  top: number;
  bottom: number;
};

/** Đo một phần tử. Ném lỗi nếu không tìm thấy — đừng trả null rồi bỏ qua. */
export async function measure(page: Page, selector: string): Promise<BoxMetrics> {
  const m = await page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement | null;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      clientHeight: el.clientHeight,
      scrollHeight: el.scrollHeight,
      scrollTop: Math.round(el.scrollTop),
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
    };
  }, selector);
  if (!m) throw new Error(`Không tìm thấy phần tử để đo: ${selector}`);
  return m;
}

/** Mọi phần tử đang thật sự cuộn được, kèm tên để đọc log cho dễ. */
export async function scrollables(page: Page) {
  return page.evaluate(() => {
    const out: { id: string; clientHeight: number; scrollHeight: number }[] = [];
    document.querySelectorAll("*").forEach((e) => {
      const h = e as HTMLElement;
      if (h.scrollHeight - h.clientHeight > 4) {
        const cs = getComputedStyle(h);
        if (cs.overflowY === "auto" || cs.overflowY === "scroll") {
          out.push({
            id: h.getAttribute("data-testid") ?? h.tagName.toLowerCase(),
            clientHeight: h.clientHeight,
            scrollHeight: h.scrollHeight,
          });
        }
      }
    });
    return out;
  });
}

export async function viewportHeight(page: Page): Promise<number> {
  return page.evaluate(() => window.innerHeight);
}

/**
 * Mở một đường dẫn và CHỐT là đã tới đúng nơi.
 *
 * Bị đá về `/login` mà vẫn chạy tiếp thì mọi khẳng định phía sau là về trang
 * đăng nhập chứ không phải bề mặt đang cần đo — đúng khuôn "xanh rỗng".
 */
export async function gotoAndConfirm(page: Page, url: string, expectPath: RegExp) {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle").catch(() => {
    /* mạng bận là chuyện thường, các phép đo bên dưới vẫn tự chờ */
  });
  const path = new URL(page.url()).pathname;
  expect(
    path,
    `Mong tới ${expectPath} nhưng dừng ở ${path}. Bề mặt này đòi phiên đăng nhập, ` +
      `hoặc dữ liệu đã đổi — ĐỪNG coi đây là xanh.`,
  ).toMatch(expectPath);
}

/**
 * Đăng nhập học sinh test để đo bất biến layout (D-433, D-393).
 */
export async function loginStudent(page: Page, email: string, password: string) {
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
