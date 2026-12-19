import { describe, expect, it, vi, beforeEach } from "vitest";
import { waitFor, within } from "@testing-library/react";
import { renderWithProviders, screen, userEvent } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import GrantSeatsDialog from "./GrantSeatsDialog";

vi.mock("next/navigation", async () => {
  const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
  return { ...actual, useRouter: () => ({ refresh: vi.fn() }) };
});

/**
 * Spied, not rendered: proving "tier 1 shows no toast" (spec §7.6) means proving
 * nothing was handed to the snackbar at all. Querying for one particular string
 * proves nothing when that string has no code path — which is how this file's
 * previous assertion stayed green while testing nothing (D-321 / F3).
 */
const snackbar = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("@/contexts/SnackbarContext", async () => {
  const actual = await vi.importActual<typeof import("@/contexts/SnackbarContext")>(
    "@/contexts/SnackbarContext",
  );
  return { ...actual, useSnackbar: () => snackbar };
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: { bonusSeats: 40 } }),
    }),
  );
});

function renderDialog(over: Partial<Parameters<typeof GrantSeatsDialog>[0]> = {}) {
  return renderWithProviders(
    <SnackbarProvider>
      <GrantSeatsDialog
        open
        onClose={vi.fn()}
        userId="u1"
        email="t@x.com"
        currentBonusSeats={0}
        currentExpiresAt={null}
        {...over}
      />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

describe("GrantSeatsDialog", () => {
  it("keeps save available and paints invalid client fields after submit", async () => {
    const user = userEvent.setup();
    renderDialog();
    const save = screen.getByRole("button", { name: /^Save$/i });
    expect(save).toBeEnabled();
    await user.clear(screen.getByLabelText(/Days/i));
    await user.click(save);

    expect(screen.getByLabelText(/Days/i)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/Reason/i)).toHaveAttribute("aria-invalid", "true");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("revalidates red fields while editing until their values are valid", async () => {
    const user = userEvent.setup();
    renderDialog();
    const days = screen.getByLabelText(/Days/i);
    const reason = screen.getByLabelText(/Reason/i);
    await user.clear(days);
    await user.click(screen.getByRole("button", { name: /^Save$/i }));

    await user.type(days, "0");
    await user.type(reason, "   ");
    expect(days).toHaveAttribute("aria-invalid", "true");
    expect(reason).toHaveAttribute("aria-invalid", "true");

    await user.clear(days);
    await user.type(days, "2");
    await user.type(reason, "capacity correction");
    expect(days).toHaveAttribute("aria-invalid", "false");
    expect(reason).toHaveAttribute("aria-invalid", "false");
  });

  it("allows seats=0 (revoke) when days+reason are set", async () => {
    const user = userEvent.setup();
    renderDialog({ currentBonusSeats: 40 });
    await user.clear(screen.getByLabelText(/Extra seats/i, { selector: "input" }));
    await user.type(screen.getByLabelText(/Extra seats/i, { selector: "input" }), "0");
    await user.clear(screen.getByLabelText(/Days/i));
    await user.type(screen.getByLabelText(/Days/i), "30");
    await user.type(screen.getByLabelText(/Reason/i), "revoke grant");
    const save = screen.getByRole("button", { name: /^Save$/i });
    await user.click(save);
    expect(fetch).toHaveBeenCalledWith(
      "/api/admin/users/u1/seats",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ seats: 0, days: 30, reason: "revoke grant" }),
      }),
    );
  });

  it("shows a server field error under the matching input without a toast", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({
        success: false,
        error: "errors.validation",
        fields: { reason: "errors.field.seatReasonRequired" },
      }),
    } as Response);
    const user = userEvent.setup();
    renderDialog();
    await user.type(screen.getByLabelText(/Reason/i), "pilot");
    await user.click(screen.getByRole("button", { name: /^Save$/i }));

    expect(await screen.findByText("Enter a reason for this seat change.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Reason/i)).toHaveAttribute("aria-invalid", "true");
    // Tier 1 is field-only: no toast (§7.6) and no duplicate banner in the dialog.
    expect(snackbar.error).not.toHaveBeenCalled();
    expect(within(screen.getByRole("dialog")).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows user-facing 401 prose in the form banner", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ success: false, error: "Only administrators can grant seats." }),
    } as Response);
    const user = userEvent.setup();
    renderDialog();
    await user.type(screen.getByLabelText(/Reason/i), "pilot");
    await user.click(screen.getByRole("button", { name: /^Save$/i }));

    const dialog = screen.getByRole("dialog");
    expect(
      await within(dialog).findByText("Only administrators can grant seats."),
    ).toBeInTheDocument();
  });

  it("routes a 500 response to the system snackbar, not the form banner", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ success: false, error: "errors.generic" }),
    } as Response);
    const user = userEvent.setup();
    renderDialog();
    await user.type(screen.getByLabelText(/Reason/i), "pilot");
    await user.click(screen.getByRole("button", { name: /^Save$/i }));

    // Spec §9b step 4 (D-321): the generic placeholder becomes this dialog's
    // own message rather than "Something went wrong."
    await waitFor(() => expect(snackbar.error).toHaveBeenCalledWith("Request failed."));
    expect(within(screen.getByRole("dialog")).queryByRole("alert")).not.toBeInTheDocument();
  });

  /**
   * `Number("") === 0`, so an EMPTY seats box passed validation and PATCHed
   * `seats: 0` — an absolute assignment that revokes every bonus seat. Blank is
   * "I typed nothing", not "revoke"; only a typed 0 may revoke.
   */
  it("refuses to submit an empty seats box instead of silently revoking all seats", async () => {
    const user = userEvent.setup();
    renderDialog({ currentBonusSeats: 40 });
    await user.clear(screen.getByLabelText(/Extra seats/i, { selector: "input" }));
    await user.type(screen.getByLabelText(/Reason/i), "pilot");
    await user.click(screen.getByRole("button", { name: /^Save$/i }));

    expect(screen.getByLabelText(/Extra seats/i, { selector: "input" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("revalidates a red seats box while editing until the value is valid", async () => {
    const user = userEvent.setup();
    renderDialog();
    const seats = screen.getByLabelText(/Extra seats/i, { selector: "input" });
    await user.clear(seats);
    await user.type(seats, "-5");
    await user.type(screen.getByLabelText(/Reason/i), "pilot");
    await user.click(screen.getByRole("button", { name: /^Save$/i }));

    expect(seats).toHaveAttribute("aria-invalid", "true");
    expect(fetch).not.toHaveBeenCalled();

    // Still negative → stays red.
    await user.clear(seats);
    await user.type(seats, "-1");
    expect(seats).toHaveAttribute("aria-invalid", "true");

    await user.clear(seats);
    await user.type(seats, "12");
    expect(seats).toHaveAttribute("aria-invalid", "false");
  });

  it("shows a banner when the server names a field that is not rendered", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({
        success: false,
        error: "errors.validation",
        fields: { missingControl: "errors.field.required" },
      }),
    } as Response);
    const user = userEvent.setup();
    renderDialog();
    await user.type(screen.getByLabelText(/Reason/i), "pilot");
    await user.click(screen.getByRole("button", { name: /^Save$/i }));

    await waitFor(() =>
      expect(within(screen.getByRole("dialog")).getByText("Request failed.")).toBeInTheDocument(),
    );
    // Never-silent banner, but still not a toast.
    expect(snackbar.error).not.toHaveBeenCalled();
  });

  it("shows a spinner on Save while the seat-grant request is in flight", async () => {
    let resolveFetch!: (v: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            resolveFetch = () =>
              resolve({
                ok: true,
                json: async () => ({ success: true, data: { bonusSeats: 40 } }),
              });
          }),
      ),
    );
    const user = userEvent.setup();
    renderDialog();
    await user.type(screen.getByLabelText(/Reason/i), "pilot");
    await user.click(screen.getByRole("button", { name: /^Save$/i }));

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveFetch(undefined);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });
});
