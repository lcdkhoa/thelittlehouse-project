import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import TempPasswordDialog from "./TempPasswordDialog";

function renderDialog(
  overrides: Partial<Parameters<typeof TempPasswordDialog>[0]> = {},
  locale: "vi" | "en" = "vi",
) {
  const props: Parameters<typeof TempPasswordDialog>[0] = {
    open: true,
    user: { emailVerified: true, isDemo: false, hasGoogle: false },
    onConfirm: vi.fn(async () => ({
      password: "TmpPwd123456",
      expiresAt: "2026-12-06T00:00:00.000Z",
    })),
    onClose: vi.fn(),
    ...overrides,
  };
  return {
    ...renderWithProviders(
      <SnackbarProvider>
        <TempPasswordDialog {...props} />
      </SnackbarProvider>,
      { locale },
    ),
    props,
  };
}

describe("TempPasswordDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("emailVerified=true, real user: single confirmation step mentioning logout, forced change, and 7 days", async () => {
    const u = userEvent.setup();
    const { props } = renderDialog({
      user: { emailVerified: true, isDemo: false, hasGoogle: false },
    });

    expect(screen.getByText(/Mọi phiên đăng nhập.*bị đăng xuất.*7 ngày/)).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Cấp mật khẩu tạm" }));

    await waitFor(() => expect(props.onConfirm).toHaveBeenCalledTimes(1));
  });

  it("emailVerified=false: requires 2 warning steps before calling onConfirm, and Cancel never calls onConfirm", async () => {
    const u = userEvent.setup();
    const { props } = renderDialog({
      user: { emailVerified: false, isDemo: false, hasGoogle: false },
    });

    expect(screen.getByText(/chưa từng được xác minh/i)).toBeInTheDocument();
    expect(props.onConfirm).not.toHaveBeenCalled();

    // Cancel at step 1 does not call onConfirm
    await u.click(screen.getByRole("button", { name: "Hủy" }));
    expect(props.onConfirm).not.toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalledTimes(1);

    // Re-open, advance to step 2, then cancel at step 2
    const { props: propsCancelStep2 } = renderDialog({
      user: { emailVerified: false, isDemo: false, hasGoogle: false },
    });
    await u.click(screen.getAllByRole("button", { name: "Tiếp tục" })[0]);
    expect(propsCancelStep2.onConfirm).not.toHaveBeenCalled();
    expect(
      screen.getByText(/không đăng nhập được bằng mật khẩu tạm cho tới khi xác minh email/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/sửa email trước/i)).toBeInTheDocument();

    await u.click(screen.getAllByRole("button", { name: "Hủy" }).at(-1)!);
    expect(propsCancelStep2.onConfirm).not.toHaveBeenCalled();
    expect(propsCancelStep2.onClose).toHaveBeenCalledTimes(1);

    // Re-open and walk through both steps to confirm
    const { props: props2 } = renderDialog({
      user: { emailVerified: false, isDemo: false, hasGoogle: false },
    });
    await u.click(screen.getAllByRole("button", { name: "Tiếp tục" }).at(-1)!);
    await u.click(screen.getAllByRole("button", { name: "Cấp mật khẩu tạm" }).at(-1)!);
    await waitFor(() => expect(props2.onConfirm).toHaveBeenCalledTimes(1));
  });

  it("isDemo=true: single step mentioning previous password stops working, without forced-change wording", async () => {
    const u = userEvent.setup();
    const { props } = renderDialog({
      user: { emailVerified: true, isDemo: true, hasGoogle: false },
    });

    expect(screen.getByText("Mật khẩu cũ sẽ không dùng được nữa.")).toBeInTheDocument();
    expect(screen.queryByText(/đổi mật khẩu/i)).not.toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: "Cấp mật khẩu tạm" }));
    await waitFor(() => expect(props.onConfirm).toHaveBeenCalledTimes(1));
  });

  it("hasGoogle=true: shows Google sign-in hint in the confirmation step", () => {
    renderDialog({
      user: { emailVerified: true, isDemo: false, hasGoogle: true },
    });

    expect(
      screen.getByText("Người này đăng nhập được bằng Google — có thể không cần mật khẩu tạm."),
    ).toBeInTheDocument();
  });

  it("result view shows password, expiry, copy button, one-time warning, blocks Esc/backdrop, and closes only on Done", async () => {
    const u = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    const { props } = renderDialog();

    await u.click(screen.getByRole("button", { name: "Cấp mật khẩu tạm" }));

    expect(await screen.findByText("TmpPwd123456")).toBeInTheDocument();
    expect(screen.getByText(/Hết hạn:/)).toBeInTheDocument();
    expect(screen.getByText(/Đóng hộp thoại là mất vĩnh viễn/)).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: "Sao chép" }));
    expect(writeText).toHaveBeenCalledWith("TmpPwd123456");

    // Esc and backdrop click must NOT close the result dialog
    await u.keyboard("{Escape}");
    const backdrop = document.querySelector(".MuiBackdrop-root");
    if (backdrop) fireEvent.click(backdrop);
    expect(props.onClose).not.toHaveBeenCalled();

    // Only "Xong" closes
    await u.click(screen.getByRole("button", { name: "Xong" }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("double-clicking confirm quickly invokes onConfirm only once", async () => {
    let resolveReq!: (v: { password: string; expiresAt: string | null } | null) => void;
    const onConfirm = vi.fn(
      () =>
        new Promise<{ password: string; expiresAt: string | null } | null>((r) => {
          resolveReq = r;
        }),
    );
    renderDialog({ onConfirm });

    const btn = screen.getByRole("button", { name: "Cấp mật khẩu tạm" });
    // Gộp 2 click vào cùng một batch trước khi React flush `pending` (loading=disabled).
    act(() => {
      fireEvent.click(btn);
      fireEvent.click(btn);
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);

    resolveReq({ password: "Pwd", expiresAt: null });
    expect(await screen.findByText("Pwd")).toBeInTheDocument();
  });

  it("resets back to step 1 when parent closes the dialog after a failed confirm at step 2 and reopens it", async () => {
    const u = userEvent.setup();
    const onConfirm = vi.fn(async () => null);

    function Harness() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Reopen
          </button>
          <TempPasswordDialog
            open={open}
            user={{ emailVerified: false, isDemo: false, hasGoogle: false }}
            onConfirm={async () => {
              const res = await onConfirm();
              if (!res) setOpen(false);
              return res;
            }}
            onClose={() => setOpen(false)}
          />
        </>
      );
    }

    renderWithProviders(
      <SnackbarProvider>
        <Harness />
      </SnackbarProvider>,
      { locale: "vi" },
    );

    expect(screen.getByText(/chưa từng được xác minh/i)).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Tiếp tục" }));
    expect(screen.getByText(/sửa email trước/i)).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: "Cấp mật khẩu tạm" }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await u.click(screen.getByRole("button", { name: "Reopen" }));
    expect(await screen.findByText(/chưa từng được xác minh/i)).toBeInTheDocument();
    expect(screen.queryByText(/sửa email trước/i)).not.toBeInTheDocument();
  });

  it("shows copyFailed toast when navigator.clipboard.writeText rejects", async () => {
    const u = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(new Error("denied"));
    renderDialog();

    await u.click(screen.getByRole("button", { name: "Cấp mật khẩu tạm" }));
    expect(await screen.findByText("TmpPwd123456")).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: "Sao chép" }));
    expect(await screen.findByText("Sao chép thất bại")).toBeInTheDocument();
  });
});
