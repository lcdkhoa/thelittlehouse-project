import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * AuthGuard — an async server component (the authoritative route gate). We invoke
 * it directly and mock its three seams: getCurrentUser, next/headers, and
 * next/navigation's redirect (made to throw, mirroring real Next control flow).
 */

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Map([["x-pathname", "/teach"]])),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error("REDIRECT:" + url);
  }),
}));

import AuthGuard from "./index";
import { getCurrentUser } from "@/lib/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

const mockedUser = vi.mocked(getCurrentUser);
const mockedRedirect = vi.mocked(redirect);
const mockedHeaders = vi.mocked(headers);

beforeEach(() => {
  vi.clearAllMocks();
  // `clearAllMocks` xoá cả implementation của factory mock, nên phải dựng lại
  // mặc định — thiếu bước này `headers()` trả undefined và mọi test đọc
  // `x-pathname` nổ ở chỗ không liên quan.
  mockedHeaders.mockResolvedValue(new Map([["x-pathname", "/teach"]]) as never);
});

/**
 * AuthGuard giờ trả về [<SessionSentinel/>, children] chứ không chỉ children,
 * nên đọc qua hai helper này thay vì so thẳng `props.children`.
 */
function renderedChildren(el: { props: { children: unknown } }): unknown[] {
  const kids = el.props.children;
  return Array.isArray(kids) ? kids : [kids];
}
function hasSentinel(el: { props: { children: unknown } }): boolean {
  return renderedChildren(el).some(
    (child) =>
      typeof child === "object" &&
      child !== null &&
      typeof (child as { type?: unknown }).type === "function",
  );
}

describe("AuthGuard", () => {
  it("renders children for a signed-in user (no role restriction)", async () => {
    mockedUser.mockResolvedValue({ id: "u1", role: "student" } as never);
    const el = await AuthGuard({ children: "CONTENT" });
    expect(renderedChildren(el)).toContain("CONTENT");
    expect(mockedRedirect).not.toHaveBeenCalled();
  });

  it("mount kèm chốt chặn client — mất session khi đang đứng trên trang phải bị đá ra", async () => {
    mockedUser.mockResolvedValue({ id: "u1", role: "student" } as never);
    const el = await AuthGuard({ children: "CONTENT" });
    expect(hasSentinel(el)).toBe(true);
  });

  it("redirects a signed-out visitor to /login with a next param", async () => {
    mockedUser.mockResolvedValue(null as never);
    await expect(AuthGuard({ children: "x" })).rejects.toThrow(/REDIRECT:\/login\?next=/);
    expect(mockedRedirect).toHaveBeenCalledWith(expect.stringContaining("/login?next="));
  });

  it("redirects a signed-in user who lacks the required role", async () => {
    mockedUser.mockResolvedValue({ id: "u1", role: "student" } as never);
    await expect(AuthGuard({ children: "x", roles: ["teacher", "admin"] })).rejects.toThrow(
      /REDIRECT:\/courses/,
    );
  });

  it("renders children when the user has an allowed role", async () => {
    mockedUser.mockResolvedValue({ id: "u1", role: "teacher" } as never);
    const el = await AuthGuard({ children: "CONTENT", roles: ["teacher", "admin"] });
    expect(renderedChildren(el)).toContain("CONTENT");
    expect(mockedRedirect).not.toHaveBeenCalled();
  });

  it("đá sang cổng chọn vai trò khi chưa được hỏi — TRƯỚC cả khối roles", async () => {
    mockedUser.mockResolvedValue({ id: "u1", role: "student", roleChosenAt: null } as never);
    await expect(AuthGuard({ children: "x", roles: ["teacher", "admin"] })).rejects.toThrow(
      /REDIRECT:\/onboarding\/role/,
    );
  });

  // Bug 2026-08-16: cổng vai trò không biết người dùng đang đứng ở đâu, nên sau
  // khi chọn vai trò họ rơi về /courses — mất luôn link chia sẻ đang mở dở.
  it("mang đường đang đứng vào ?next= khi đá về cổng chọn vai trò", async () => {
    mockedUser.mockResolvedValue({ id: "u1", role: "student", roleChosenAt: null } as never);
    mockedHeaders.mockResolvedValue(
      new Map([["x-pathname", "/courses/he-tieu-hoa/learn?share=abc123"]]) as never,
    );
    await expect(AuthGuard({ children: "x" })).rejects.toThrow(/REDIRECT:/);
    expect(mockedRedirect).toHaveBeenCalledWith(
      "/onboarding/role?next=%2Fcourses%2Fhe-tieu-hoa%2Flearn%3Fshare%3Dabc123",
    );
  });

  it("đá về cổng vai trò KHÔNG kèm next khi thiếu x-pathname", async () => {
    mockedUser.mockResolvedValue({ id: "u1", role: "student", roleChosenAt: null } as never);
    mockedHeaders.mockResolvedValue(new Map() as never);
    await expect(AuthGuard({ children: "x" })).rejects.toThrow(/REDIRECT:/);
    expect(mockedRedirect).toHaveBeenCalledWith("/onboarding/role");
  });

  it("đá sang /onboarding/password kèm ?next= khi phiên bị đánh dấu forcePasswordChange", async () => {
    mockedUser.mockResolvedValue({
      id: "u1",
      role: "student",
      roleChosenAt: new Date(),
      forcePasswordChange: true,
    } as never);
    mockedHeaders.mockResolvedValue(new Map([["x-pathname", "/my-learning?tab=1"]]) as never);
    await expect(AuthGuard({ children: "x" })).rejects.toThrow(/REDIRECT:\/onboarding\/password/);
    expect(mockedRedirect).toHaveBeenCalledWith(
      "/onboarding/password?next=%2Fmy-learning%3Ftab%3D1",
    );
  });

  it("ưu tiên /onboarding/password TRƯỚC /onboarding/role khi vừa forcePasswordChange vừa roleChosenAt=null", async () => {
    mockedUser.mockResolvedValue({
      id: "u1",
      role: "student",
      roleChosenAt: null,
      forcePasswordChange: true,
    } as never);
    mockedHeaders.mockResolvedValue(new Map([["x-pathname", "/teach"]]) as never);
    await expect(AuthGuard({ children: "x", roles: ["teacher", "admin"] })).rejects.toThrow(
      /REDIRECT:\/onboarding\/password\?next=%2Fteach/,
    );
    expect(mockedRedirect).toHaveBeenCalledTimes(1);
    expect(mockedRedirect).toHaveBeenCalledWith("/onboarding/password?next=%2Fteach");
  });

  it("allowAnonymous vẫn đá người đã đăng nhập đang forcePasswordChange về /onboarding/password", async () => {
    mockedUser.mockResolvedValue({
      id: "u1",
      role: "student",
      roleChosenAt: new Date(),
      forcePasswordChange: true,
    } as never);
    await expect(AuthGuard({ children: "x", allowAnonymous: true })).rejects.toThrow(
      /REDIRECT:\/onboarding\/password/,
    );
  });

  describe("allowAnonymous", () => {
    it("renders children without redirect when viewer is anonymous and allowAnonymous is true", async () => {
      mockedUser.mockResolvedValue(null as never);
      const el = await AuthGuard({ children: "GUEST_CONTENT", allowAnonymous: true });
      expect(renderedChildren(el)).toContain("GUEST_CONTENT");
      expect(mockedRedirect).not.toHaveBeenCalled();
      expect(hasSentinel(el)).toBe(false);
    });

    it("vẫn đá người ĐÃ ĐĂNG NHẬP chưa chọn vai về cổng chọn vai kể cả khi allowAnonymous: true", async () => {
      mockedUser.mockResolvedValue({ id: "u1", role: "student", roleChosenAt: null } as never);
      await expect(AuthGuard({ children: "x", allowAnonymous: true })).rejects.toThrow(
        /REDIRECT:\/onboarding\/role/,
      );
      expect(mockedRedirect).toHaveBeenCalledWith(expect.stringContaining("/onboarding/role"));
    });

    it("renders children and mounts SessionSentinel for a signed-in user when allowAnonymous is true", async () => {
      mockedUser.mockResolvedValue({
        id: "u1",
        role: "student",
        roleChosenAt: new Date(),
      } as never);
      const el = await AuthGuard({ children: "USER_CONTENT", allowAnonymous: true });
      expect(renderedChildren(el)).toContain("USER_CONTENT");
      expect(mockedRedirect).not.toHaveBeenCalled();
      expect(hasSentinel(el)).toBe(true);
    });
  });
});
