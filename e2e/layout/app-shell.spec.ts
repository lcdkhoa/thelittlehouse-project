import { expect, test } from "@playwright/test";
import { APP_SCROLL, gotoAndConfirm, measure, scrollables, viewportHeight } from "./measure";

/**
 * Bất biến của VỎ APP (`ClientWrapper`) — D-393.
 *
 * Đây là những điều D-390 dựng nên và D-392 gần như xoá mất. Không unit test nào
 * chốt được chúng: jsdom trả 0 cho mọi số đo layout.
 *
 * Cần HAI bề mặt công khai vì hai bất biến hỏi hai câu khác nhau:
 *   · `/verify` — NGẮN hơn một màn hình. Đúng trang D-390 đã dùng để đo
 *     (`footer.bottom === window.innerHeight === 900`); con số đó nay là cổng,
 *     không còn là một dòng trong commit message.
 *   · `/terms`  — DÀI hơn một màn hình (đo được 900/5306). Trang ngắn không có
 *     gì cuộn cả, nên câu hỏi "ai là rãnh cuộn" chỉ có nghĩa ở đây.
 */

/** Không có khoảng trắng nào dưới chân trang — cách hỏng của D-390. */
async function gapBelowFooter(page: import("@playwright/test").Page) {
  return page.evaluate((sel) => {
    const scroller = document.querySelector(sel) as HTMLElement;
    const footer = document.querySelector("footer") as HTMLElement;
    const footerBottomInContent =
      footer.getBoundingClientRect().bottom -
      scroller.getBoundingClientRect().top +
      scroller.scrollTop;
    return Math.round(scroller.scrollHeight - footerBottomInContent);
  }, APP_SCROLL);
}

test.describe("vỏ app — trang ngắn hơn màn hình", () => {
  test.beforeEach(async ({ page }) => {
    await gotoAndConfirm(page, "/verify", /^\/verify$/);
  });

  test("chân trang tụt xuống đáy màn hình", async ({ page }) => {
    const shell = await measure(page, APP_SCROLL);
    // Bất biến chỉ có nghĩa khi trang thật sự NGẮN. Nói ra thay vì lặng lẽ
    // cho qua: một ngày nào đó `/verify` dài ra thì phải đổi bề mặt đo, chứ
    // không phải bỏ bất biến.
    expect(
      shell.scrollHeight,
      `/verify không còn ngắn hơn một màn hình (${shell.scrollHeight} > ${shell.clientHeight}). ` +
        `Đổi sang một trang ngắn khác, đừng xoá bất biến này.`,
    ).toBeLessThanOrEqual(shell.clientHeight + 2);

    const footer = await measure(page, "footer");
    expect(Math.abs(footer.bottom - (await viewportHeight(page)))).toBeLessThanOrEqual(2);
  });

  test("không có khoảng trắng nào dưới chân trang", async ({ page }) => {
    expect(await gapBelowFooter(page)).toBeLessThanOrEqual(2);
  });
});

test.describe("vỏ app — trang dài hơn màn hình", () => {
  test.beforeEach(async ({ page }) => {
    await gotoAndConfirm(page, "/terms", /^\/terms$/);
  });

  test("vỏ app là rãnh cuộn duy nhất", async ({ page }) => {
    const shell = await measure(page, APP_SCROLL);
    expect(
      shell.scrollHeight,
      `/terms không còn dài hơn một màn hình — bất biến "ai là rãnh cuộn" thành vô nghĩa.`,
    ).toBeGreaterThan(shell.clientHeight + 100);

    // Hai rãnh cuộn lồng nhau ở tầng vỏ nghĩa là có trang tự dựng rãnh riêng,
    // và reset-cuộn khi đổi trang (`ClientWrapper`) sẽ không với tới nó.
    expect((await scrollables(page)).map((s) => s.id)).toEqual(["app-scroll"]);
  });

  test("không có khoảng trắng nào dưới chân trang", async ({ page }) => {
    expect(await gapBelowFooter(page)).toBeLessThanOrEqual(2);
  });
});
