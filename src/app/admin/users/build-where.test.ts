import { describe, expect, it } from "vitest";
import { buildUsersWhere, isOverSeatsFilter } from "./build-where";

const base = { q: "", role: "", status: "", tier: "", overSeatIds: null };

describe("buildUsersWhere", () => {
  it("không tham số nào → không lọc gì", () => {
    expect(buildUsersWhere(base)).toEqual({});
  });

  it("vai trò CSV → { in: [...] }", () => {
    expect(buildUsersWhere({ ...base, role: "teacher,student" }).role).toEqual({
      in: ["teacher", "student"],
    });
  });

  it("vai trò rỗng KHÔNG sinh { in: [] } — nếu không bảng trắng trơn", () => {
    expect("role" in buildUsersWhere({ ...base, role: "" })).toBe(false);
  });

  it("lọc theo gói đăng ký", () => {
    expect(buildUsersWhere({ ...base, tier: "premium,ultra" }).AND).toEqual([
      { tier: { in: ["premium", "ultra"] } },
    ]);
  });

  // `User.tier` là `String?` và bảng render `u.tier ?? "free"` (page.tsx), nên một
  // dòng tier NULL hiện là "Miễn phí". Lọc "Miễn phí" mà chỉ `{ in: ["free"] }`
  // thì dòng đó biến mất — hiển thị và bộ lọc nói hai điều khác nhau.
  it("lọc 'free' phải bắt cả tier NULL", () => {
    expect(buildUsersWhere({ ...base, tier: "free" }).AND).toEqual([
      { OR: [{ tier: { in: ["free"] } }, { tier: null }] },
    ]);
  });

  it("lọc gói không gồm 'free' thì không cần bắt NULL", () => {
    expect(buildUsersWhere({ ...base, tier: "ultra" }).AND).toEqual([{ tier: { in: ["ultra"] } }]);
  });

  it("tier rỗng KHÔNG sinh điều kiện nào", () => {
    expect(buildUsersWhere({ ...base, tier: "" }).AND).toBeUndefined();
  });

  it("lọc gói + tìm kiếm cùng lúc thì cả hai điều kiện đều còn", () => {
    expect(buildUsersWhere({ ...base, q: "an", tier: "free" }).AND).toHaveLength(2);
  });

  it("tìm kiếm + lọc 'đang hoạt động' cùng lúc: CẢ HAI phải còn, gộp trong AND", () => {
    const where = buildUsersWhere({ ...base, q: "an", status: "active" });
    expect(where.AND).toHaveLength(2);
    // Không được có khoá OR ở cấp cao nhất — đó là dấu hiệu một điều kiện bị đè.
    expect("OR" in where).toBe(false);
  });

  it("chọn cả active lẫn banned = không lọc trạng thái (hai giá trị phủ hết tập)", () => {
    const where = buildUsersWhere({ ...base, status: "active,banned" });
    expect(where.AND).toBeUndefined();
  });

  it("overSeats rỗng cho tập rỗng — chủ đích, nghĩa là 'không ai vượt ghế'", () => {
    expect(buildUsersWhere({ ...base, overSeatIds: [] }).id).toEqual({ in: [] });
  });

  it("overSeats không bật thì không đụng tới id", () => {
    expect("id" in buildUsersWhere(base)).toBe(false);
  });
});

// `?filter=` là nhóm "single": `parseFilters` cắt còn giá trị ĐẦU, nên chip trong
// popup sáng lên với `?filter=overSeats,linhTinh`. Nếu server so khớp cả chuỗi thì
// chip sáng mà bộ lọc ghế không chạy — người dùng thấy badge nhưng danh sách sai.
describe("isOverSeatsFilter", () => {
  it("khớp giá trị đơn", () => {
    expect(isOverSeatsFilter("overSeats")).toBe(true);
  });

  it("URL nhồi thêm giá trị vẫn nhận — khớp cách popup đọc nhóm single", () => {
    expect(isOverSeatsFilter("overSeats,linhTinh")).toBe(true);
  });

  it("bỏ khoảng trắng thừa", () => {
    expect(isOverSeatsFilter(" overSeats ")).toBe(true);
  });

  it("rỗng hoặc giá trị khác → không bật lọc ghế", () => {
    expect(isOverSeatsFilter("")).toBe(false);
    expect(isOverSeatsFilter("khongPhai")).toBe(false);
    expect(isOverSeatsFilter("linhTinh,overSeats")).toBe(false);
  });
});
