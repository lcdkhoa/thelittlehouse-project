import { describe, expect, it } from "vitest";
import { needsRoleChoice } from "./needsRoleChoice";

const base = { id: "u1", email: "a@b.c", tier: "free", tierExpiresAt: null, themePreset: null };

describe("needsRoleChoice", () => {
  it("bắt tài khoản chưa bao giờ được hỏi (OAuth)", () => {
    expect(needsRoleChoice({ ...base, role: "student", roleChosenAt: null })).toBe(true);
  });

  it("bỏ qua tài khoản đã chọn — kể cả khi chọn ĐÚNG student", () => {
    expect(needsRoleChoice({ ...base, role: "student", roleChosenAt: new Date() })).toBe(false);
  });

  it("bỏ qua admin dù mốc còn null — admin không bao giờ tự chọn vai, chặn là khoá chết họ", () => {
    expect(needsRoleChoice({ ...base, role: "admin", roleChosenAt: null })).toBe(false);
  });

  it("bắt teacher chưa đóng dấu (không có nhánh ưu ái theo vai)", () => {
    expect(needsRoleChoice({ ...base, role: "teacher", roleChosenAt: null })).toBe(true);
  });

  it("teacher đã đóng dấu thì đi tiếp — co-teacher cũng chỉ là teacher, không có nhánh riêng", () => {
    expect(needsRoleChoice({ ...base, role: "teacher", roleChosenAt: new Date(0) })).toBe(false);
  });
});
