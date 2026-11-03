import { describe, expect, it } from "vitest";
import { DEFAULT_ROUTE } from "@/configs/constants";
import { homeFor } from "./home-for";

describe("homeFor — lối vào theo vai trò (D-433)", () => {
  it("học sinh vào trang học tập cá nhân", () => {
    expect(homeFor("student")).toBe("/my-learning");
  });

  it("giáo viên vào khu soạn bài và quản lý giảng dạy", () => {
    // Co-teacher có role "teacher" trong hệ thống phân quyền (D-213) nên dùng chung nhánh này
    expect(homeFor("teacher")).toBe("/teach");
  });

  it("quản trị viên vào khu quản trị", () => {
    expect(homeFor("admin")).toBe("/admin");
  });

  it("vai trò rỗng, null, undefined hoặc không hợp lệ rơi về DEFAULT_ROUTE", () => {
    expect(homeFor(null)).toBe(DEFAULT_ROUTE);
    expect(homeFor(undefined)).toBe(DEFAULT_ROUTE);
    expect(homeFor("")).toBe(DEFAULT_ROUTE);
    expect(homeFor("hacker")).toBe(DEFAULT_ROUTE);
    expect(homeFor("unknown_role")).toBe(DEFAULT_ROUTE);
  });

  it("an toàn trước prototype pollution, trả về DEFAULT_ROUTE cho các thuộc tính kế thừa (F9)", () => {
    expect(homeFor("constructor")).toBe(DEFAULT_ROUTE);
    expect(homeFor("__proto__")).toBe(DEFAULT_ROUTE);
    expect(homeFor("toString")).toBe(DEFAULT_ROUTE);
    expect(homeFor("valueOf")).toBe(DEFAULT_ROUTE);
  });
});
