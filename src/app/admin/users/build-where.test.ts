import { describe, expect, it } from "vitest";
import { buildUsersWhere } from "./build-where";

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
    expect(buildUsersWhere({ ...base, tier: "premium,ultra" }).tier).toEqual({
      in: ["premium", "ultra"],
    });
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
