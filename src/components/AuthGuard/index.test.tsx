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
import { redirect } from "next/navigation";

const mockedUser = vi.mocked(getCurrentUser);
const mockedRedirect = vi.mocked(redirect);

beforeEach(() => {
  vi.clearAllMocks();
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
});
