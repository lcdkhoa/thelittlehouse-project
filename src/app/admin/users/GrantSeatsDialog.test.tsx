import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import GrantSeatsDialog from "./GrantSeatsDialog";

vi.mock("next/navigation", async () => {
  const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
  return { ...actual, useRouter: () => ({ refresh: vi.fn() }) };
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
  it("disables save when days or reason is missing", async () => {
    const user = userEvent.setup();
    renderDialog();
    const save = screen.getByRole("button", { name: /^Save$/i });
    expect(save).toBeDisabled();
    await user.clear(screen.getByLabelText(/Days/i));
    await user.type(screen.getByLabelText(/Reason/i), "pilot");
    expect(save).toBeDisabled();
  });

  it("allows seats=0 (revoke) when days+reason are set", async () => {
    const user = userEvent.setup();
    renderDialog({ currentBonusSeats: 40 });
    await user.clear(screen.getByLabelText(/Extra seats/i));
    await user.type(screen.getByLabelText(/Extra seats/i), "0");
    await user.clear(screen.getByLabelText(/Days/i));
    await user.type(screen.getByLabelText(/Days/i), "30");
    await user.type(screen.getByLabelText(/Reason/i), "revoke grant");
    const save = screen.getByRole("button", { name: /^Save$/i });
    expect(save).toBeEnabled();
    await user.click(save);
    expect(fetch).toHaveBeenCalledWith(
      "/api/admin/users/u1/seats",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ seats: 0, days: 30, reason: "revoke grant" }),
      }),
    );
  });
});
