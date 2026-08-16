import { describe, expect, it } from "vitest";
import { authCallbackNext, readNextParam, safeNextPath } from "./safe-next";

/** `/<ký tự có mã `code`>/evil.com` — dựng bằng mã để nguồn không chứa byte vô hình. */
const withChar = (code: number) => `/${String.fromCharCode(code)}/evil.com`;

describe("safeNextPath", () => {
  it("nhận đường dẫn cùng gốc có query", () => {
    expect(safeNextPath("/courses/he-tieu-hoa/learn?share=abc123")).toBe(
      "/courses/he-tieu-hoa/learn?share=abc123",
    );
  });

  it.each([
    ["null", null],
    ["rỗng", ""],
    ["tuyệt đối", "https://evil.com/x"],
    ["giao-thức-tương-đối", "//evil.com"],
    ["gạch ngược (trình duyệt chuẩn hoá thành //)", "/\\evil.com"],
    ["không bắt đầu bằng /", "courses"],
  ])("từ chối %s", (_label, input) => {
    expect(safeNextPath(input)).toBeNull();
  });

  // Trình duyệt XOÁ tab / xuống dòng / về đầu dòng khỏi URL trước khi giải, nên
  // "/<TAB>/evil.com" trở thành "//evil.com" — `startsWith("//")` không bắt được.
  // Luật cũ trong `LoginForm.nextTarget()` chỉ chặn "\\" nên khe này từng mở.
  it.each([
    ["tab (0x09)", 0x09],
    ["xuống dòng (0x0a)", 0x0a],
    ["về đầu dòng (0x0d)", 0x0d],
    ["null (0x00)", 0x00],
    ["khoảng trắng (0x20)", 0x20],
    ["DEL (0x7f)", 0x7f],
  ])("từ chối đường dẫn có %s", (_label, code) => {
    expect(safeNextPath(withChar(code as number))).toBeNull();
  });
});

describe("authCallbackNext", () => {
  it("trả đúng đường dẫn khi better-auth chấp nhận được", () => {
    expect(authCallbackNext("/courses/he-tieu-hoa/learn?share=abc123")).toBe(
      "/courses/he-tieu-hoa/learn?share=abc123",
    );
  });

  // better-auth/dist/auth/trusted-origins.mjs:15 — regex không cho "#".
  // Truyền thô sẽ bị ném INVALID_CALLBACK_URL và nút Google chết hẳn.
  it("lùi về /courses khi đường dẫn có ký tự better-auth từ chối", () => {
    expect(authCallbackNext("/courses/x#frag")).toBe("/courses");
  });

  it("lùi về /courses khi next không an toàn", () => {
    expect(authCallbackNext("https://evil.com")).toBe("/courses");
  });

  it("lùi về /courses khi không có next", () => {
    expect(authCallbackNext(null)).toBe("/courses");
  });

  // `SocialButtons` dựng `newUserCallbackURL` = "/onboarding/role?next=<mã hoá>".
  // Đó là một chuỗi KHÁC với `next`, và better-auth kiểm nó bằng CÙNG regex —
  // nếu nó rớt thì nút Google ném FORBIDDEN chứ không chỉ đi sai chỗ.
  it("chuỗi /onboarding/role?next=<đã mã hoá> vẫn lọt cửa better-auth", () => {
    const composed = `/onboarding/role?next=${encodeURIComponent(
      "/courses/he-tieu-hoa/learn?share=abc123&lesson=l1",
    )}`;
    expect(authCallbackNext(composed)).toBe(composed);
  });
});

describe("readNextParam", () => {
  it("đọc next từ chuỗi query", () => {
    expect(readNextParam("?next=%2Fcourses%2Fx%3Fshare%3D1")).toBe("/courses/x?share=1");
  });

  // searchParams.get() lấy giá trị ĐẦU; ta cố ý lấy CUỐI để một tham số bị nối
  // thêm không âm thầm ghi đè ý định của link gốc.
  it("lấy giá trị CUỐI khi next xuất hiện nhiều lần", () => {
    expect(readNextParam("?next=/a&next=/b")).toBe("/b");
  });

  it("trả null khi không có next", () => {
    expect(readNextParam("?foo=1")).toBeNull();
  });
});
