import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import UnlockForm from "./UnlockForm";

/** Password unlock for a gated module (module_access_lock). */

const refresh = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

type Scope = "module" | "section" | "lesson";

function render(
  props: { scope?: Scope; targetId?: string; simulate?: boolean; shareToken?: string } = {},
) {
  return renderWithProviders(withSnackbar(<UnlockForm scope="module" targetId="m1" {...props} />), {
    locale: "en",
  });
}

function submitPassword(value = "secret") {
  fireEvent.change(document.querySelector('input[type="password"]') as HTMLInputElement, {
    target: { value },
  });
  fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
}

beforeEach(() => refresh.mockClear());
afterEach(() => vi.unstubAllGlobals());

describe("UnlockForm", () => {
  it("POSTs the password and refreshes on success", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) }));
    vi.stubGlobal("fetch", fetchMock);
    render();
    fireEvent.change(document.querySelector('input[type="password"]') as HTMLInputElement, {
      target: { value: "secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/modules/m1/unlock",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body).toEqual({ password: "secret" });
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("gửi kèm share token trong query param khi có (D-443)", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) }));
    vi.stubGlobal("fetch", fetchMock);
    render({ shareToken: "guest-token" });
    fireEvent.change(document.querySelector('input[type="password"]') as HTMLInputElement, {
      target: { value: "guestpass" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/modules/m1/unlock?share=guest-token",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("surfaces the server error and does not refresh", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        json: async () => ({ success: false, error: "Wrong password" }),
      })),
    );
    render();
    fireEvent.change(document.querySelector('input[type="password"]') as HTMLInputElement, {
      target: { value: "nope" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));

    expect(await screen.findByText("Wrong password")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("BUG: sai mật khẩu hiện lỗi ĐÚNG NGÔN NGỮ dưới ô Mật khẩu, không phải câu tiếng Anh của server", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 403,
        json: async () => ({
          success: false,
          error: "UNLOCK_PASSWORD_INCORRECT",
          field: "password",
        }),
      })),
    );
    renderWithProviders(withSnackbar(<UnlockForm scope="section" targetId="s1" />), {
      locale: "vi",
    });
    fireEvent.change(document.querySelector('input[type="password"]') as HTMLInputElement, {
      target: { value: "sai" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Mở khoá" }));

    const input = document.querySelector('input[type="password"]') as HTMLInputElement;
    await waitFor(() => expect(input).toHaveAttribute("aria-invalid", "true"));
    const helperId = input.getAttribute("aria-describedby");
    expect(helperId).toBeTruthy();
    expect(document.getElementById(helperId!)).toHaveTextContent(
      "Mật khẩu chưa đúng. Hãy kiểm tra lại với giáo viên.",
    );
    expect(screen.queryByText(/Incorrect password|UNLOCK_PASSWORD_INCORRECT/)).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });
  it.each([
    ["module", "/api/modules/t1/unlock", "Protected module"],
    ["section", "/api/sections/t1/unlock", "Locked lesson group"],
    ["lesson", "/api/lessons/t1/unlock", "Locked lesson"],
  ] as const)("scope %s gọi %s và hiện tiêu đề riêng của tầng", async (scope, url, title) => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) }));
    vi.stubGlobal("fetch", fetchMock);
    render({ scope, targetId: "t1" });
    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    submitPassword();
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(url, expect.objectContaining({ method: "POST" })),
    );
  });

  it("không ở chế độ mô phỏng thì KHÔNG thêm ?simulate=1", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) }));
    vi.stubGlobal("fetch", fetchMock);
    render();
    submitPassword();
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/modules/m1/unlock", expect.anything()),
    );
  });

  it("BUG (D-410 §6.1): ở chế độ mô phỏng phải gửi ?simulate=1", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) }));
    vi.stubGlobal("fetch", fetchMock);
    render({ simulate: true });
    submitPassword();
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/modules/m1/unlock?simulate=1",
        expect.anything(),
      ),
    );
  });

  // D-347/D5: text-swapped to "Unlocking…" with no spinner.
  it("spins beside the Unlocking… label while the password is checked", async () => {
    let release!: () => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            release = () => resolve({ ok: true, json: async () => ({ success: true }) });
          }),
      ),
    );
    render();
    fireEvent.change(document.querySelector('input[type="password"]') as HTMLInputElement, {
      target: { value: "secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));

    const btn = await screen.findByRole("button", { name: /Unlocking/ });
    expect(btn.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    expect(window.getComputedStyle(btn).color).not.toBe("rgba(0, 0, 0, 0)");
    expect(btn).toBeDisabled();
    release();
  });
});
