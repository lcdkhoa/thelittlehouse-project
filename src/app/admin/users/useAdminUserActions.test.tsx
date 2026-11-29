import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import type { ReactNode } from "react";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { useAdminUserActions } from "./useAdminUserActions";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh, back: vi.fn() }),
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <LocaleProvider>
    <SnackbarProvider>{children}</SnackbarProvider>
  </LocaleProvider>
);

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: {} }) })),
  );
  push.mockClear();
  refresh.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("useAdminUserActions", () => {
  it("changeTier calls PATCH /api/admin/users/[id]/tier with tier and months", async () => {
    const { result } = renderHook(
      () => useAdminUserActions({ id: "u1", banned: false, isSelf: false }),
      { wrapper },
    );

    await act(async () => {
      const ok = await result.current.changeTier("premium", 3);
      expect(ok).toBe(true);
    });

    expect(fetch).toHaveBeenCalledWith(
      "/api/admin/users/u1/tier",
      expect.objectContaining({
        method: "PATCH",
        headers: expect.objectContaining({ "Content-Type": "application/json" }),
      }),
    );

    const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
      (c) => c[0] === "/api/admin/users/u1/tier",
    );
    const body = JSON.parse(call![1].body);
    expect(body).toEqual({ tier: "premium", months: 3 });
    expect(refresh).toHaveBeenCalled();
  });

  it("changeTier with free tier omits months", async () => {
    const { result } = renderHook(
      () => useAdminUserActions({ id: "u1", banned: false, isSelf: false }),
      { wrapper },
    );

    await act(async () => {
      await result.current.changeTier("free");
    });

    const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
      (c) => c[0] === "/api/admin/users/u1/tier",
    );
    const body = JSON.parse(call![1].body);
    expect(body).toEqual({ tier: "free" });
  });

  it("sendReset calls POST /api/admin/users/[id]/reset-password", async () => {
    const { result } = renderHook(
      () => useAdminUserActions({ id: "u1", banned: false, isSelf: false }),
      { wrapper },
    );

    await act(async () => {
      await result.current.sendReset();
    });

    expect(fetch).toHaveBeenCalledWith(
      "/api/admin/users/u1/reset-password",
      expect.objectContaining({ method: "POST" }),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("ban calls POST /api/admin/users/[id]/ban with reason", async () => {
    const { result } = renderHook(
      () => useAdminUserActions({ id: "u1", banned: false, isSelf: false }),
      { wrapper },
    );

    await act(async () => {
      await result.current.ban("spamming");
    });

    expect(fetch).toHaveBeenCalledWith(
      "/api/admin/users/u1/ban",
      expect.objectContaining({ method: "POST" }),
    );
    const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
      (c) => c[0] === "/api/admin/users/u1/ban",
    );
    const body = JSON.parse(call![1].body);
    expect(body).toEqual({ reason: "spamming" });
    expect(refresh).toHaveBeenCalled();
  });

  it("unban calls DELETE /api/admin/users/[id]/ban", async () => {
    const { result } = renderHook(
      () => useAdminUserActions({ id: "u1", banned: true, isSelf: false }),
      { wrapper },
    );

    await act(async () => {
      await result.current.unban();
    });

    expect(fetch).toHaveBeenCalledWith(
      "/api/admin/users/u1/ban",
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("sendLoginWarning calls POST /api/admin/users/[id]/login-warning", async () => {
    const { result } = renderHook(
      () => useAdminUserActions({ id: "u1", banned: false, isSelf: false }),
      { wrapper },
    );

    await act(async () => {
      const ok = await result.current.sendLoginWarning();
      expect(ok).toBe(true);
    });

    expect(fetch).toHaveBeenCalledWith(
      "/api/admin/users/u1/login-warning",
      expect.objectContaining({ method: "POST" }),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("revokeAll calls POST /api/admin/users/[id]/sessions/revoke-all", async () => {
    const { result } = renderHook(
      () => useAdminUserActions({ id: "u1", banned: false, isSelf: false }),
      { wrapper },
    );

    await act(async () => {
      const ok = await result.current.revokeAll();
      expect(ok).toBe(true);
    });

    expect(fetch).toHaveBeenCalledWith(
      "/api/admin/users/u1/sessions/revoke-all",
      expect.objectContaining({ method: "POST" }),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("setTempPassword calls POST /api/admin/users/[id]/set-password and returns credentials", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          {
            success: true,
            data: { id: "u1", password: "TempPass1234", expiresAt: "2026-12-06T00:00:00.000Z" },
          },
          { status: 200 },
        ),
      ),
    );
    const { result } = renderHook(
      () => useAdminUserActions({ id: "u1", banned: false, isSelf: false }),
      { wrapper },
    );

    let creds: unknown = null;
    await act(async () => {
      creds = await result.current.setTempPassword();
    });

    expect(fetch).toHaveBeenCalledWith(
      "/api/admin/users/u1/set-password",
      expect.objectContaining({ method: "POST" }),
    );
    expect(creds).toEqual({
      id: "u1",
      password: "TempPass1234",
      expiresAt: "2026-12-06T00:00:00.000Z",
    });
    expect(refresh).toHaveBeenCalled();
  });

  it("setTempPassword returns null and populates error on 403", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ success: false, error: "CANNOT_SET_ADMIN_PASSWORD" }, { status: 403 }),
      ),
    );
    const { result } = renderHook(
      () => useAdminUserActions({ id: "u1", banned: false, isSelf: false }),
      { wrapper },
    );

    let creds: unknown = "unset";
    await act(async () => {
      creds = await result.current.setTempPassword();
    });

    expect(creds).toBeNull();
    expect(result.current.error).toBe("Không thể cấp mật khẩu tạm cho tài khoản quản trị.");
  });
});
