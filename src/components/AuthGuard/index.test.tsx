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

describe("AuthGuard", () => {
  it("renders children for a signed-in user (no role restriction)", async () => {
    mockedUser.mockResolvedValue({ id: "u1", role: "student" } as never);
    const el = await AuthGuard({ children: "CONTENT" });
    expect(el.props.children).toBe("CONTENT");
    expect(mockedRedirect).not.toHaveBeenCalled();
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
    expect(el.props.children).toBe("CONTENT");
    expect(mockedRedirect).not.toHaveBeenCalled();
  });
});
