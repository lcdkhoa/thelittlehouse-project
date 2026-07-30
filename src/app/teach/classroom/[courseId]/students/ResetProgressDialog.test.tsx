import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ResetProgressDialog from "./ResetProgressDialog";

vi.mock("next/navigation", async () => {
  const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
  return {
    ...actual,
    useRouter: () => ({ refresh: vi.fn() }),
  };
});

describe("ResetProgressDialog", () => {
  it("keeps confirm disabled until the learner name is typed exactly", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: true, data: {} }),
      }),
    );
    renderWithProviders(
      <SnackbarProvider>
        <ResetProgressDialog
          open
          onClose={vi.fn()}
          classId="cls-m"
          userId="u1"
          userName="Ann Lee"
        />
      </SnackbarProvider>,
      { locale: "en" },
    );
    expect(screen.getByText(/WILL DELETE/i)).toBeInTheDocument();
    expect(screen.getByText(/WILL KEEP/i)).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: /^Reset progress$/i });
    expect(confirm).toBeDisabled();
    await user.type(screen.getByLabelText(/Type «Ann Lee»/i), "Ann Lee");
    expect(confirm).toBeEnabled();
    await user.click(confirm);
    expect(fetch).toHaveBeenCalledWith(
      "/api/classes/cls-m/reset-progress",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ userId: "u1" }),
      }),
    );
  });
});
