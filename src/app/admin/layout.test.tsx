import { beforeEach, describe, expect, it, vi } from "vitest";

const mockCookies = vi.fn();
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/admin-overview", () => ({ getAdminBadges: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Map([["x-pathname", "/admin"]])),
  cookies: () => mockCookies(),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error("REDIRECT:" + url);
  }),
}));

import AdminLayout from "./layout";
import { getCurrentUser } from "@/lib/auth";
import { getAdminBadges } from "@/lib/admin-overview";
import { redirect } from "next/navigation";

const mockedUser = vi.mocked(getCurrentUser);
const mockedGetBadges = vi.mocked(getAdminBadges);
const mockedRedirect = vi.mocked(redirect);

describe("AdminLayout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCookies.mockResolvedValue({ get: () => undefined });
  });

  it("redirects an unauthenticated visitor to /login and getAdminBadges is never called", async () => {
    mockedUser.mockResolvedValue(null as never);

    const el = AdminLayout({ children: "CONTENT", crumbs: "CRUMBS" }) as {
      type: (props: unknown) => Promise<unknown>;
      props: unknown;
    };
    await expect(el.type(el.props)).rejects.toThrow(/REDIRECT:\/login/);
    expect(mockedRedirect).toHaveBeenCalledWith(expect.stringContaining("/login"));
    expect(mockedGetBadges).not.toHaveBeenCalled();
  });

  it("redirects a non-admin user (student) and getAdminBadges is never called", async () => {
    mockedUser.mockResolvedValue({ id: "u1", role: "student" } as never);

    const el = AdminLayout({ children: "CONTENT", crumbs: "CRUMBS" }) as {
      type: (props: unknown) => Promise<unknown>;
      props: unknown;
    };
    await expect(el.type(el.props)).rejects.toThrow(/REDIRECT:\/courses/);
    expect(mockedRedirect).toHaveBeenCalledWith("/courses");
    expect(mockedGetBadges).not.toHaveBeenCalled();
  });

  it("redirects a non-admin user (teacher) and getAdminBadges is never called", async () => {
    mockedUser.mockResolvedValue({ id: "u2", role: "teacher" } as never);

    const el = AdminLayout({ children: "CONTENT", crumbs: "CRUMBS" }) as {
      type: (props: unknown) => Promise<unknown>;
      props: unknown;
    };
    await expect(el.type(el.props)).rejects.toThrow(/REDIRECT:\/courses/);
    expect(mockedRedirect).toHaveBeenCalledWith("/courses");
    expect(mockedGetBadges).not.toHaveBeenCalled();
  });

  it("renders AdminShell with fetched badges for an admin user", async () => {
    mockedUser.mockResolvedValue({ id: "u3", role: "admin" } as never);
    mockedGetBadges.mockResolvedValue({ certificates: 4, orders: 1, health: 3 });

    const el = AdminLayout({ children: "ADMIN_CHILDREN", crumbs: "CRUMBS" }) as {
      type: (props: { children: unknown }) => Promise<{ props: { children: unknown } }>;
      props: { children: unknown };
    };
    const guardResult = await el.type(el.props);
    expect(mockedRedirect).not.toHaveBeenCalled();

    // The guard renders [SessionSentinel, children]
    // The children contains AdminShellWithBadges (an async server component)
    const kids = Array.isArray(guardResult.props.children)
      ? guardResult.props.children
      : [guardResult.props.children];
    const shellWithBadgesElement = kids.find(
      (k: { type?: { name?: string } }) => k?.type?.name === "AdminShellWithBadges",
    );
    expect(shellWithBadgesElement).toBeDefined();

    // Call AdminShellWithBadges
    const shell = await shellWithBadgesElement.type(shellWithBadgesElement.props);
    expect(mockedGetBadges).toHaveBeenCalledTimes(1);
    expect(shell.props.badges).toEqual({ certificates: 4, orders: 1, health: 3 });
    expect(shell.props.children).toBe("ADMIN_CHILDREN");
  });

  it("admin pages still render when the badge query fails", async () => {
    mockedUser.mockResolvedValue({ id: "u3", role: "admin" } as never);
    mockedGetBadges.mockRejectedValue(new Error("Database connection error"));
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const el = AdminLayout({ children: "ADMIN_CHILDREN", crumbs: "CRUMBS" }) as {
      type: (props: { children: unknown }) => Promise<{ props: { children: unknown } }>;
      props: { children: unknown };
    };
    const guardResult = await el.type(el.props);
    const kids = Array.isArray(guardResult.props.children)
      ? guardResult.props.children
      : [guardResult.props.children];
    const shellWithBadgesElement = kids.find(
      (k: { type?: { name?: string } }) => k?.type?.name === "AdminShellWithBadges",
    );
    expect(shellWithBadgesElement).toBeDefined();

    const shell = await shellWithBadgesElement.type(shellWithBadgesElement.props);
    expect(shell.props.badges).toEqual({ certificates: 0, orders: 0, health: 0 });
    expect(shell.props.children).toBe("ADMIN_CHILDREN");
    expect(consoleErrorSpy).toHaveBeenCalledWith("[admin] badges failed", expect.any(Error));

    consoleErrorSpy.mockRestore();
  });

  it("passes initialRail='collapsed' when lh_rail cookie is collapsed and forwards crumbs", async () => {
    mockedUser.mockResolvedValue({ id: "u3", role: "admin" } as never);
    mockedGetBadges.mockResolvedValue({ certificates: 0, orders: 0, health: 0 });
    mockCookies.mockResolvedValue({
      get: (name: string) => (name === "lh_rail" ? { value: "collapsed" } : undefined),
    });

    const el = AdminLayout({ children: "ADMIN_CHILDREN", crumbs: "ADMIN_CRUMBS" }) as {
      type: (props: { children: unknown }) => Promise<{ props: { children: unknown } }>;
      props: { children: unknown };
    };
    const guardResult = await el.type(el.props);
    const kids = Array.isArray(guardResult.props.children)
      ? guardResult.props.children
      : [guardResult.props.children];
    const shellWithBadgesElement = kids.find(
      (k: { type?: { name?: string } }) => k?.type?.name === "AdminShellWithBadges",
    );
    const shell = await shellWithBadgesElement.type(shellWithBadgesElement.props);
    expect(shell.props.initialRail).toBe("collapsed");
    expect(shell.props.crumbs).toBe("ADMIN_CRUMBS");
  });

  it("passes initialRail='expanded' when lh_rail cookie is absent", async () => {
    mockedUser.mockResolvedValue({ id: "u3", role: "admin" } as never);
    mockedGetBadges.mockResolvedValue({ certificates: 0, orders: 0, health: 0 });
    mockCookies.mockResolvedValue({ get: () => undefined });

    const el = AdminLayout({ children: "ADMIN_CHILDREN", crumbs: "ADMIN_CRUMBS" }) as {
      type: (props: { children: unknown }) => Promise<{ props: { children: unknown } }>;
      props: { children: unknown };
    };
    const guardResult = await el.type(el.props);
    const kids = Array.isArray(guardResult.props.children)
      ? guardResult.props.children
      : [guardResult.props.children];
    const shellWithBadgesElement = kids.find(
      (k: { type?: { name?: string } }) => k?.type?.name === "AdminShellWithBadges",
    );
    const shell = await shellWithBadgesElement.type(shellWithBadgesElement.props);
    expect(shell.props.initialRail).toBe("expanded");
  });
});
