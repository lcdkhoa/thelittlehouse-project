import { describe, expect, it } from "vitest";
import { COURSE_LEVELS } from "./validation";
import {
  categoryBrowseHref,
  levelBrowseHref,
  levelToSlug,
  resolveLegacyBrowseRedirect,
  slugToLevel,
} from "./browse-routes";

describe("slug cấp học", () => {
  it.each(COURSE_LEVELS)("khứ hồi %s không mất mát", (level) => {
    expect(slugToLevel(levelToSlug(level))).toBe(level);
  });

  it("sinh slug chữ thường, gạch nối", () => {
    expect(levelToSlug("TIEU_HOC")).toBe("tieu-hoc");
    expect(levelToSlug("NGUOI_DI_LAM")).toBe("nguoi-di-lam");
    expect(levelToSlug("THPT")).toBe("thpt");
  });

  it("slug lạ ⇒ null, KHÔNG ném và KHÔNG đoán bừa", () => {
    expect(slugToLevel("khong-co-that")).toBeNull();
    expect(slugToLevel("")).toBeNull();
  });

  it("KHÔNG nhận dạng enum thô ở vị trí slug — URL chỉ có một hình dạng hợp lệ", () => {
    expect(slugToLevel("TIEU_HOC")).toBeNull();
  });
});

describe("href duyệt", () => {
  it("môn và cấp học đi hai không gian URL khác nhau", () => {
    expect(categoryBrowseHref("vat-ly")).toBe("/courses/category/vat-ly");
    expect(levelBrowseHref("THPT")).toBe("/courses/level/thpt");
  });
});

describe("chuyển hướng liên kết cũ", () => {
  it("?category= đi tới trang môn", () => {
    expect(resolveLegacyBrowseRedirect({ category: "toan" })).toBe("/courses/category/toan");
  });

  it("?level= đi tới trang cấp học", () => {
    expect(resolveLegacyBrowseRedirect({ level: "THCS" })).toBe("/courses/level/thcs");
  });

  it("có cả hai ⇒ ưu tiên môn (một URL chỉ về được một chỗ)", () => {
    expect(resolveLegacyBrowseRedirect({ category: "toan", level: "THCS" })).toBe(
      "/courses/category/toan",
    );
  });

  it('giá trị "all" của chip cũ KHÔNG phải bộ lọc ⇒ không chuyển hướng', () => {
    expect(resolveLegacyBrowseRedirect({ category: "all" })).toBeNull();
    expect(resolveLegacyBrowseRedirect({ level: "all" })).toBeNull();
  });

  it('"all" ở một trục không được che mất trục kia', () => {
    expect(resolveLegacyBrowseRedirect({ category: "all", level: "THPT" })).toBe(
      "/courses/level/thpt",
    );
  });

  it("cấp học rác ⇒ không chuyển hướng (thà ở /courses còn hơn ném 404)", () => {
    expect(resolveLegacyBrowseRedirect({ level: "KHONG_CO_THAT" })).toBeNull();
  });

  it("chuỗi rỗng không phải bộ lọc", () => {
    expect(resolveLegacyBrowseRedirect({ category: "", level: "" })).toBeNull();
  });

  it("không có tham số nào ⇒ null", () => {
    expect(resolveLegacyBrowseRedirect({})).toBeNull();
  });
});
