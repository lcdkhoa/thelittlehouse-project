import { describe, expect, it } from "vitest";
import { isPlayerRoute, PLAYER_ROUTE } from "./player-route";

describe("isPlayerRoute", () => {
  it("khớp trang học bài và route con của nó", () => {
    expect(isPlayerRoute("/courses/he-tieu-hoa/learn")).toBe(true);
    expect(isPlayerRoute("/courses/he-tieu-hoa/learn/")).toBe(true);
    expect(isPlayerRoute("/courses/he-tieu-hoa/learn/notes")).toBe(true);
  });

  it("KHÔNG khớp trang tổng quan khoá học — đó là trang công khai, có chrome đầy đủ", () => {
    expect(isPlayerRoute("/courses/he-tieu-hoa")).toBe(false);
    expect(isPlayerRoute("/courses")).toBe(false);
  });

  it("KHÔNG khớp route chỉ TRÙNG TIỀN TỐ với `learn`", () => {
    // Ranh giới phải là `/` hoặc hết chuỗi. Thiếu nó thì `/learners` cũng bị
    // coi là trang học bài và mất cả thanh trên lẫn chân trang.
    expect(isPlayerRoute("/courses/he-tieu-hoa/learners")).toBe(false);
    expect(isPlayerRoute("/courses/he-tieu-hoa/learn-more")).toBe(false);
  });

  it("KHÔNG khớp khi slug bị thiếu hoặc lồng thêm một cấp", () => {
    expect(isPlayerRoute("/courses//learn")).toBe(false);
    expect(isPlayerRoute("/courses/a/b/learn")).toBe(false);
  });

  it("nhận pathname chứ không nhận URL đầy đủ", () => {
    // Truyền cả query vào thì không khớp — hợp đồng của hàm nói rõ điều đó, và
    // gọi sai sẽ làm trang học bài mất chiều cao riêng mà không có lỗi nào nổ.
    expect(isPlayerRoute("/courses/x/learn?lesson=abc")).toBe(false);
    expect(isPlayerRoute("https://ngoinhanho.com.vn/courses/x/learn")).toBe(false);
  });

  it("regex không giữ trạng thái giữa hai lần gọi", () => {
    // Cầu chì: thêm cờ `g` vào `PLAYER_ROUTE` sẽ làm `lastIndex` dính lại, và
    // cùng một chuỗi lúc khớp lúc không — lỗi rất khó lần ra.
    expect(PLAYER_ROUTE.test("/courses/x/learn")).toBe(true);
    expect(PLAYER_ROUTE.test("/courses/x/learn")).toBe(true);
  });
});
