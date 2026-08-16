import { expect, type Page } from "@playwright/test";

/**
 * Dụng cụ đo dùng chung cho cổng bất biến layout (D-393).
 *
 * Mọi hàm ở đây trả về **số đo thật của trình duyệt**. Không hàm nào suy diễn,
 * và không hàm nào được im lặng bỏ qua: một bề mặt không đo được phải làm test
 * ĐỎ hoặc skip có in lý do — "xanh vì không kiểm gì cả" đúng là lớp lỗi mà cổng
 * này sinh ra để chặn.
 */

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
 * Token trong `LAYOUT_PLAYER_URL` còn hiệu lực không.
 *
 * Token bị xoay vòng / tắt / khoá bị xoá đều cho ra cùng một màn hình
 * `ShareLinkNotice` (D-391), và khi đó `lesson-scroll` KHÔNG BAO GIỜ xuất hiện.
 * Không bắt riêng ca này thì cổng chỉ báo timeout chung chung sau 25 giây, và
 * người đọc log ở đúng lúc deploy phải đi đoán xem hỏng vì code hay vì dữ liệu.
 */
export async function assertShareLinkStillValid(page: Page) {
  const notice = page.locator("[data-testid='share-link-notice']");
  if (await notice.isVisible().catch(() => false)) {
    const kind = await notice.getAttribute("data-kind");
    throw new Error(
      `LAYOUT_PLAYER_URL không còn dùng được (ShareLinkNotice kind="${kind}"). ` +
        `Token đã bị xoay vòng/tắt, hoặc khoá đã bị xoá. ` +
        `Chạy \`npm run seed:qa-layout\` rồi cập nhật secret LAYOUT_PLAYER_URL. ` +
        `ĐÂY LÀ LỖI DỮ LIỆU, KHÔNG PHẢI LỖI LAYOUT.`,
    );
  }
}

/**
 * Qua cổng khách của trình phát nếu nó hiện ra (link `?share=`, D-233).
 * Cổng có HAI bước: chọn đường "vào học với tư cách khách", rồi mới nhập tên.
 */
export async function passGuestGateIfPresent(page: Page) {
  const guestPath = page.getByText(/vào học với tư cách khách|continue as a guest/i).first();
  // PHẢI chờ, không được hỏi "có hiện không" rồi bỏ qua: cổng do client dựng
  // sau khi hydrate, nên hỏi sớm một nhịp là nhận `false` rồi đi tiếp — và mọi
  // phép đo sau đó là đo LỚP PHỦ, không phải đo trình phát. Đã cắn: ảnh chụp
  // lúc lỗi cho thấy cổng còn nguyên trên màn hình trong khi test tưởng đã qua.
  try {
    await guestPath.waitFor({ state: "visible", timeout: 20_000 });
  } catch {
    return; // Không có cổng khách: link không phải `?share=`, hoặc đã có phiên.
  }
  await guestPath.click();
  const name = page.getByRole("textbox").first();
  await name.waitFor({ state: "visible" });
  await name.fill("Layout Guard");
  await name.press("Enter");
  // Cổng là lớp phủ toàn màn hình; đo khi nó còn đó là đo nhầm.
  await guestPath.waitFor({ state: "hidden" });
}
