import { describe, expect, it, vi, beforeEach } from "vitest";
import type { ReactNode } from "react";
import { renderHook, act } from "@testing-library/react";

const useSession = vi.fn();
const signOut = vi.fn();
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    useSession: () => useSession(),
    signOut: (...args: unknown[]) => signOut(...args),
  },
}));

import { AuthProvider, useAuth } from "./AuthContext";

function wrapper({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}

function renderAuth() {
  return renderHook(() => useAuth(), { wrapper });
}

beforeEach(() => {
  vi.clearAllMocks();
  signOut.mockResolvedValue(undefined);
  // useSession always exposes refetch in production; stub it so AuthContext's
  // refetchSession wrapper doesn't throw when older tests omit it.
  useSession.mockReturnValue({ data: null, isPending: false, refetch: vi.fn() });
});

describe("AuthContext", () => {
  it("returns anonymous state when there is no session", () => {
    useSession.mockReturnValue({ data: null, isPending: false });
    const { result } = renderAuth();
    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.isLoading).toBe(false);
  });

  it("reflects isPending as isLoading", () => {
    useSession.mockReturnValue({ data: null, isPending: true });
    const { result } = renderAuth();
    expect(result.current.isLoading).toBe(true);
  });

  it("maps a full session user with string dates through", () => {
    useSession.mockReturnValue({
      data: {
        user: {
          id: "u1",
          email: "a@b.com",
          name: "Alice",
          image: "img.png",
          phone: "123",
          dateOfBirth: "1990-01-01T00:00:00.000Z",
          gender: "female",
          role: "teacher",
          emailVerified: true,
          createdAt: "2020-01-01T00:00:00.000Z",
        },
      },
      isPending: false,
    });
    const { result } = renderAuth();
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user).toMatchObject({
      id: "u1",
      email: "a@b.com",
      name: "Alice",
      image: "img.png",
      phone: "123",
      dateOfBirth: "1990-01-01T00:00:00.000Z",
      gender: "female",
      role: "teacher",
      emailVerified: true,
      createdAt: "2020-01-01T00:00:00.000Z",
    });
  });

  it("serializes Date instances for dateOfBirth and createdAt", () => {
    const dob = new Date("1985-05-05T00:00:00.000Z");
    const created = new Date("2019-09-09T00:00:00.000Z");
    useSession.mockReturnValue({
      data: {
        user: {
          id: "u2",
          email: "d@e.com",
          role: "admin",
          dateOfBirth: dob,
          createdAt: created,
        },
      },
      isPending: false,
    });
    const { result } = renderAuth();
    expect(result.current.user?.dateOfBirth).toBe(dob.toISOString());
    expect(result.current.user?.createdAt).toBe(created.toISOString());
    expect(result.current.user?.role).toBe("admin");
  });

  it("falls back optional fields to undefined and role to student", () => {
    useSession.mockReturnValue({
      data: {
        user: {
          id: "u3",
          email: "x@y.com",
          role: "weird-role",
          dateOfBirth: null,
          createdAt: null,
        },
      },
      isPending: false,
    });
    const { result } = renderAuth();
    expect(result.current.user).toMatchObject({
      id: "u3",
      email: "x@y.com",
      role: "student",
    });
    expect(result.current.user?.name).toBeUndefined();
    expect(result.current.user?.image).toBeUndefined();
    expect(result.current.user?.phone).toBeUndefined();
    expect(result.current.user?.gender).toBeUndefined();
    expect(result.current.user?.dateOfBirth).toBeUndefined();
    expect(result.current.user?.createdAt).toBeUndefined();
    expect(result.current.user?.emailVerified).toBeUndefined();
  });

  it("normalizes a missing role to student", () => {
    useSession.mockReturnValue({
      data: { user: { id: "u4", email: "n@o.com" } },
      isPending: false,
    });
    const { result } = renderAuth();
    expect(result.current.user?.role).toBe("student");
  });

  it("delegates signOut to the auth client", async () => {
    const refetch = vi.fn();
    useSession.mockReturnValue({
      data: { user: { id: "u5", email: "s@o.com", role: "student" } },
      isPending: false,
      refetch,
    });
    const { result } = renderAuth();
    await act(async () => {
      await result.current.signOut();
    });
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("delegates refetchSession to useSession().refetch (not getSession)", async () => {
    const refetch = vi.fn().mockResolvedValue(undefined);
    useSession.mockReturnValue({
      data: { user: { id: "u6", email: "r@e.com", role: "student" } },
      isPending: false,
      refetch,
    });
    const { result } = renderAuth();
    await act(async () => {
      await result.current.refetchSession();
    });
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("useAuth returns anonymous defaults outside a provider", () => {
    const { result } = renderHook(() => useAuth());
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.user).toBeNull();
    expect(result.current.refetchSession).toEqual(expect.any(Function));
  });
});
