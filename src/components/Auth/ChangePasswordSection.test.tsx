import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ChangePasswordSection from "./ChangePasswordSection";

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

const snackbar = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}));
vi.mock("@/contexts/SnackbarContext", async () => {
  const actual = await vi.importActual<typeof import("@/contexts/SnackbarContext")>(
    "@/contexts/SnackbarContext",
  );
  return { ...actual, useSnackbar: () => snackbar };
});

type PasswordResult =
  | {
      status?: number;
      success?: boolean;
      error?: string;
      field?: string;
      fields?: Record<string, string>;
    }
  | "reject";

/**
 * Stub POST /api/account/password with a REAL `Response`. A plain `{ ok, json }`
 * object has no `clone()`, which turns a business failure into a fake network
 * error the moment anything in the chain sniffs the body (D-322).
 */
function mockPassword(result: PasswordResult) {
  const fetchMock = vi.fn(async () => {
    if (result === "reject") throw new Error("offline");
    const { status = 200, success = true, ...rest } = result;
    return Response.json({ success, ...rest, ...(success ? { data: {} } : {}) }, { status });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const field = {
  current: () => screen.getByLabelText(/Current password/),
  next: () => screen.getByLabelText(/^New password/),
  confirm: () => screen.getByLabelText(/Confirm new password/),
};
const submit = () => screen.getByRole("button", { name: "Change password" });

/** Fill the three inputs. */
async function fill(user: ReturnType<typeof userEvent.setup>, cur: string, nw: string, cf: string) {
  await user.type(field.current(), cur);
  await user.type(field.next(), nw);
  await user.type(field.confirm(), cf);
}

const render = () => renderWithProviders(withSnackbar(<ChangePasswordSection />));

beforeEach(() => {
  vi.clearAllMocks();
  // `vi.hoisted` mocks survive restoreAllMocks, so a toast raised by the PREVIOUS
  // test would satisfy a `toHaveBeenCalled()` here — and wrongly fail a
  // `not.toHaveBeenCalled()` (D-323).
  snackbar.error.mockClear();
  snackbar.success.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ChangePasswordSection — autofill", () => {
  // Chrome ignores autocomplete="off" for password-manager fill, and
  // "current-password" actively invites it (the saved password was being filled
  // into this card on load). "new-password" is the token it does respect.
  it("declares new-password on all three fields so nothing is autofilled", () => {
    render();
    for (const get of [field.current, field.next, field.confirm]) {
      expect(get()).toHaveAttribute("autocomplete", "new-password");
    }
  });

  // The card owns a form element so Chrome cannot pair a profile text input
  // (phone) with this password box as a login form.
  it("keeps its inputs inside their own form marked autocomplete=off", () => {
    render();
    const form = field.current().closest("form");
    expect(form).not.toBeNull();
    expect(form).toHaveAttribute("autocomplete", "off");
    expect(form).toContainElement(field.next());
    expect(form).toContainElement(field.confirm());
  });
});

// Spec §7.1: a disabled Save button hides WHICH box is wrong. The button stays
// live and submitting paints the empty boxes instead.
describe("ChangePasswordSection — submit gating", () => {
  it("keeps submit enabled on an empty form and reports each missing box", async () => {
    const user = userEvent.setup();
    const fetchMock = mockPassword({});
    render();

    expect(submit()).toBeEnabled();
    await user.click(submit());

    await waitFor(() => expect(screen.getAllByText("This field is required.")).toHaveLength(3));
    // Nothing was sent, and a field-level error never also raises a toast (§7.6).
    expect(fetchMock).not.toHaveBeenCalled();
    expect(snackbar.error).not.toHaveBeenCalled();
  });

  it("focuses the first offending box so it cannot be missed off-screen", async () => {
    const user = userEvent.setup();
    mockPassword({});
    render();

    await user.type(field.next(), "new-pass-long");
    await user.type(field.confirm(), "new-pass-long");
    await user.click(submit());

    await waitFor(() => expect(field.current()).toHaveFocus());
  });

  it("rejects a new password below the minimum length", async () => {
    const user = userEvent.setup();
    const fetchMock = mockPassword({});
    render();

    await fill(user, "old-pass", "abc", "abc");
    await user.click(submit());

    expect(
      await screen.findByText("The new password needs at least 8 characters."),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("ChangePasswordSection — confirm match", () => {
  it("flags a mismatch inline and never calls the API", async () => {
    const user = userEvent.setup();
    const fetchMock = mockPassword({});
    render();

    await fill(user, "old-pass", "new-pass-long", "different");
    await user.click(submit());

    expect(await screen.findByText("Passwords do not match.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("clears the mismatch as soon as the confirmation is corrected — no resubmit", async () => {
    const user = userEvent.setup();
    mockPassword({});
    render();
    await fill(user, "old-pass", "new-pass-long", "wrong");
    await user.click(submit());
    await screen.findByText("Passwords do not match.");

    await user.clear(field.confirm());
    await user.type(field.confirm(), "new-pass-long");

    await waitFor(() =>
      expect(screen.queryByText("Passwords do not match.")).not.toBeInTheDocument(),
    );
  });

  // Editing the NEW password is what makes the pair agree; only re-checking the
  // box under the cursor would leave `confirm` red while the two now match.
  it("clears a red confirmation when the new password is edited to match it", async () => {
    const user = userEvent.setup();
    mockPassword({});
    render();
    await fill(user, "old-pass", "new-pass-long", "other-pass-long");
    await user.click(submit());
    await screen.findByText("Passwords do not match.");

    await user.clear(field.next());
    await user.type(field.next(), "other-pass-long");

    await waitFor(() =>
      expect(screen.queryByText("Passwords do not match.")).not.toBeInTheDocument(),
    );
  });
});

describe("ChangePasswordSection — a successful change", () => {
  it("posts only the current and new password — never the confirmation", async () => {
    const user = userEvent.setup();
    const fetchMock = mockPassword({});
    render();

    await fill(user, "old-pass", "new-pass-long", "new-pass-long");
    await user.click(submit());

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse((fetchMock.mock.calls[0][1] as { body: string }).body);
    expect(body).toEqual({ currentPassword: "old-pass", newPassword: "new-pass-long" });
  });

  // D-347/D5: the button swapped its label to "Updating…" but showed no spinner —
  // a text change alone is easy to miss on a slow link. Owner's call (2026-08-07):
  // keep the verb AND add the spinner beside it (loadingPosition="start").
  it("spins next to the label — keeping the verb — while the change is in flight", async () => {
    const user = userEvent.setup();
    let release!: () => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            release = () => resolve(new Response(JSON.stringify({ success: true, data: {} })));
          }),
      ),
    );
    render();
    await fill(user, "old-pass", "new-pass-long", "new-pass-long");
    await user.click(submit());

    const btn = await screen.findByRole("button", { name: /Updating/ });
    expect(btn.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    // The verb must stay READABLE — the spinner sits beside it, not over it.
    expect(window.getComputedStyle(btn).color).not.toBe("rgba(0, 0, 0, 0)");
    expect(btn).toBeDisabled();
    release();
    await waitFor(() => expect(submit()).not.toBeDisabled());
  });

  it("confirms and clears the form so the passwords don't linger on screen", async () => {
    const user = userEvent.setup();
    mockPassword({});
    render();

    await fill(user, "old-pass", "new-pass-long", "new-pass-long");
    await user.click(submit());

    await waitFor(() => expect(snackbar.success).toHaveBeenCalledWith("Password updated."));
    await waitFor(() => expect(field.current()).toHaveValue(""));
    expect(field.next()).toHaveValue("");
    expect(field.confirm()).toHaveValue("");
  });
});

/**
 * Tier 1 — the route re-throws Better Auth's `code` as a `DomainError` carrying
 * the field it belongs to. Before this, `handleApiError` forwarded only Better
 * Auth's English `body.message` ("Invalid password"), and the component sniffed
 * it for the substring "current" — which that sentence does not contain. So the
 * wrong-password case showed raw English and blamed no box at all.
 */
describe("ChangePasswordSection — tier 1 (a box is at fault)", () => {
  it("paints the current-password box for a wrong password, with no toast", async () => {
    const user = userEvent.setup();
    mockPassword({
      status: 400,
      success: false,
      error: "INVALID_PASSWORD",
      field: "currentPassword",
    });
    render();

    await fill(user, "wrong-old", "new-pass-long", "new-pass-long");
    await user.click(submit());

    expect(await screen.findByText("Current password is incorrect.")).toBeInTheDocument();
    expect(field.current()).toBeInvalid();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(snackbar.error).not.toHaveBeenCalled();
  });

  it("localises the wrong-password message rather than echoing Better Auth's English", async () => {
    const user = userEvent.setup();
    mockPassword({
      status: 400,
      success: false,
      error: "INVALID_PASSWORD",
      field: "currentPassword",
    });
    renderWithProviders(withSnackbar(<ChangePasswordSection />), { locale: "vi" });

    await user.type(screen.getByLabelText(/Mật khẩu hiện tại/), "sai");
    await user.type(screen.getByLabelText(/^Mật khẩu mới/), "mat-khau-moi");
    await user.type(screen.getByLabelText(/Xác nhận mật khẩu mới/), "mat-khau-moi");
    // Two controls are named "Đổi mật khẩu" (the panel heading and the button).
    await user.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));

    expect(await screen.findByText("Mật khẩu hiện tại không chính xác.")).toBeInTheDocument();
    expect(screen.queryByText("Invalid password")).not.toBeInTheDocument();
    expect(screen.queryByText("INVALID_PASSWORD")).not.toBeInTheDocument();
  });

  it("paints the new-password box when the server rejects its length", async () => {
    const user = userEvent.setup();
    mockPassword({
      status: 400,
      success: false,
      error: "PASSWORD_TOO_SHORT",
      field: "newPassword",
    });
    render();

    await fill(user, "old-pass", "new-pass-long", "new-pass-long");
    await user.click(submit());

    expect(await screen.findByText("The new password is too short.")).toBeInTheDocument();
    expect(field.next()).toBeInvalid();
    expect(field.current()).not.toBeInvalid();
  });

  it("routes a zod field error onto the box it names", async () => {
    const user = userEvent.setup();
    mockPassword({
      status: 400,
      success: false,
      error: "errors.validation",
      fields: { newPassword: "errors.field.passwordMin" },
    });
    render();

    await fill(user, "old-pass", "new-pass-long", "new-pass-long");
    await user.click(submit());

    expect(
      await screen.findByText("The new password needs at least 8 characters."),
    ).toBeInTheDocument();
  });
});

describe("ChangePasswordSection — tier 2 & 3", () => {
  it("shows a banner for a refusal that belongs to no box", async () => {
    const user = userEvent.setup();
    mockPassword({
      status: 400,
      success: false,
      error: "CREDENTIAL_ACCOUNT_NOT_FOUND",
    });
    render();

    await fill(user, "old-pass", "new-pass-long", "new-pass-long");
    await user.click(submit());

    const banner = await screen.findByRole("alert");
    expect(banner).toHaveTextContent("This account has no password to change.");
    expect(snackbar.error).not.toHaveBeenCalled();
  });

  it("keeps server PROSE intact in the banner instead of a generic fallback", async () => {
    const user = userEvent.setup();
    mockPassword({
      status: 429,
      success: false,
      error: "Too many attempts, try again in 60s",
    });
    render();

    await fill(user, "old-pass", "new-pass-long", "new-pass-long");
    await user.click(submit());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many attempts, try again in 60s",
    );
  });

  it("sends a 500 to the toast, not to a box", async () => {
    const user = userEvent.setup();
    mockPassword({ status: 500, success: false });
    render();

    await fill(user, "old-pass", "new-pass-long", "new-pass-long");
    await user.click(submit());

    await waitFor(() => expect(snackbar.error).toHaveBeenCalledWith("Could not update password."));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("reports a network failure", async () => {
    const user = userEvent.setup();
    mockPassword("reject");
    render();

    await fill(user, "old-pass", "new-pass-long", "new-pass-long");
    await user.click(submit());

    // `errors.network` is a DIAGNOSIS, not a placeholder — the hook deliberately
    // keeps it instead of the caller's "Could not update password." (D-321).
    await waitFor(() =>
      expect(snackbar.error).toHaveBeenCalledWith("Network error. Please try again."),
    );
  });

  it("keeps the typed values after a failure so the user can retry", async () => {
    const user = userEvent.setup();
    mockPassword({
      status: 400,
      success: false,
      error: "INVALID_PASSWORD",
      field: "currentPassword",
    });
    render();

    await fill(user, "wrong-old", "new-pass-long", "new-pass-long");
    await user.click(submit());
    await screen.findByText("Current password is incorrect.");

    expect(field.next()).toHaveValue("new-pass-long");
  });
  it("user Google thuần: ẩn form, chỉ giải thích", () => {
    renderWithProviders(withSnackbar(<ChangePasswordSection hasPassword={false} />), {
      locale: "vi",
    });
    expect(screen.getByText(/đăng nhập bằng Google/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Mật khẩu hiện tại/i)).not.toBeInTheDocument();
  });

  it("user có mật khẩu: vẫn thấy form như cũ", () => {
    renderWithProviders(withSnackbar(<ChangePasswordSection hasPassword />), { locale: "vi" });
    expect(screen.getByLabelText(/Mật khẩu hiện tại/i)).toBeInTheDocument();
  });

  it("không truyền prop thì mặc định vẫn hiện form — chỗ gọi cũ không đổi hành vi", () => {
    renderWithProviders(withSnackbar(<ChangePasswordSection />), { locale: "vi" });
    expect(screen.getByLabelText(/Mật khẩu hiện tại/i)).toBeInTheDocument();
  });
});

describe("ChangePasswordSection — accounts without a password", () => {
  it("without a password renders no input", () => {
    const { container } = renderWithProviders(
      withSnackbar(<ChangePasswordSection hasPassword={false} />),
      { locale: "vi" },
    );
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    expect(container.querySelectorAll('input[type="password"]')).toHaveLength(0);
    expect(screen.getByText(/đăng nhập bằng Google/i)).toBeInTheDocument();
  });
});

describe("ChangePasswordSection — optional description and onChanged props (D-474)", () => {
  it("renders custom description instead of the default hint when provided", () => {
    renderWithProviders(
      withSnackbar(<ChangePasswordSection description="Custom onboarding description" />),
    );
    expect(screen.getByText("Custom onboarding description")).toBeInTheDocument();
  });

  it("calls onChanged after snackbar.success when password update succeeds", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    mockPassword({});
    renderWithProviders(withSnackbar(<ChangePasswordSection onChanged={onChanged} />));

    await fill(user, "temp-pass", "new-pass-long", "new-pass-long");
    await user.click(submit());

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(snackbar.success).toHaveBeenCalledWith("Password updated.");
    expect(snackbar.success.mock.invocationCallOrder[0]).toBeLessThan(
      onChanged.mock.invocationCallOrder[0],
    );
  });

  it("does not call onChanged when the password update fails", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    mockPassword({
      status: 400,
      success: false,
      error: "PASSWORD_UNCHANGED",
      field: "newPassword",
    });
    renderWithProviders(withSnackbar(<ChangePasswordSection onChanged={onChanged} />));

    await fill(user, "same-pass-long", "same-pass-long", "same-pass-long");
    await user.click(submit());

    expect(
      await screen.findByText("New password must be different from your current password."),
    ).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
  });
});
