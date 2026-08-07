import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import PlanFormDialog, { type PlanData } from "./PlanFormDialog";

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function plan(overrides: Partial<PlanData> = {}): PlanData {
  return {
    id: "p1",
    key: "premium",
    name: "Premium",
    rank: 1,
    description: "Full access",
    prices: [
      { interval: "MONTH", amount: 99000, isActive: true, savingPct: null, showSaving: true },
    ],
    badge: "Popular",
    order: 2,
    isActive: true,
    ...overrides,
  };
}

function renderDialog(props: Partial<Parameters<typeof PlanFormDialog>[0]> = {}) {
  const onClose = props.onClose ?? vi.fn();
  const onSaved = props.onSaved ?? vi.fn();
  const utils = renderWithProviders(
    withSnackbar(
      <PlanFormDialog
        open={props.open ?? true}
        initial={props.initial ?? null}
        onClose={onClose}
        onSaved={onSaved}
      />,
    ),
  );
  return { ...utils, onClose, onSaved };
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: {} }) })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("PlanFormDialog", () => {
  it("keeps Save enabled and paints key/name errors on submit when create fields are empty", async () => {
    renderDialog();
    expect(screen.getByText("Add plan")).toBeInTheDocument();
    expect(screen.getByLabelText(/^key$/i)).toHaveValue("");
    expect(screen.getByLabelText(/^name$/i)).toHaveValue("");
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeEnabled();

    const u = userEvent.setup();
    await u.click(save);
    expect(await screen.findByText(/Enter a plan key/i)).toBeInTheDocument();
    expect(screen.getByText(/Enter a plan name/i)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();

    await u.type(screen.getByLabelText(/^name$/i), "Ultra");
    await u.click(save);
    expect(await screen.findByText(/Enter a plan key/i)).toBeInTheDocument();
    expect(screen.queryByText(/Enter a plan name/i)).not.toBeInTheDocument();
  });

  it("seeds edit mode from initial row and disables the key field", async () => {
    renderDialog({ initial: plan() });
    expect(screen.getByText("Edit plan")).toBeInTheDocument();
    expect(screen.getByLabelText(/^key$/i)).toHaveValue("premium");
    expect(screen.getByLabelText(/^key$/i)).toBeDisabled();
    expect(screen.getByLabelText(/^name$/i)).toHaveValue("Premium");
    expect(screen.getByLabelText(/^rank$/i)).toHaveValue(1);
    expect(screen.getByLabelText(/monthly — price/i)).toHaveValue(99000);
    expect(screen.getByLabelText(/^badge$/i)).toHaveValue("Popular");
    expect(screen.getByLabelText(/^description$/i)).toHaveValue("Full access");
    expect(screen.getByLabelText(/^order$/i)).toHaveValue(2);
    expect(screen.getByRole("switch", { name: /active/i })).toBeChecked();
  });

  it("offers a price box for every purchasable term (D-284)", () => {
    renderDialog({ initial: plan() });
    expect(screen.getByLabelText(/monthly — price/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/quarterly — price/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/yearly — price/i)).toBeInTheDocument();
  });

  it("shows a term the plan does not sell as an empty price", () => {
    renderDialog({ initial: plan() });
    expect(screen.getByLabelText(/quarterly — price/i)).toHaveValue(null);
    expect(screen.getByLabelText(/yearly — price/i)).toHaveValue(null);
  });

  it("shows an empty price for a deactivated term and keeps its last price as a hint", () => {
    renderDialog({
      initial: plan({
        prices: [
          { interval: "MONTH", amount: 99000, isActive: false, savingPct: null, showSaving: true },
        ],
      }),
    });
    expect(screen.getByLabelText(/monthly — price/i)).toHaveValue(null);
    expect(screen.getByText(/last price/i)).toBeInTheDocument();
  });

  it("derives the saving badge from the monthly price as the admin types", async () => {
    const u = userEvent.setup();
    renderDialog({ initial: plan() });

    // 99.000 × 12 = 1.188.000; a 950.000 yearly price saves ~20%.
    await u.type(screen.getByLabelText(/yearly — price/i), "950000");

    // Exact match on purpose: the auto-mode hint ("Computed from the monthly
    // price: −20%") also carries the number, so a regex matches two elements.
    expect(screen.getByText("−20%")).toBeInTheDocument();
  });

  it("lets the admin pin the saving percent by hand instead", async () => {
    const u = userEvent.setup();
    renderDialog({ initial: plan() });

    await u.type(screen.getByLabelText(/yearly — price/i), "950000");
    await u.click(screen.getAllByRole("combobox")[0]);
    await u.click(screen.getByRole("option", { name: "Manual" }));
    await u.type(screen.getByLabelText(/saving %/i), "33");

    expect(screen.getByText(/−33%/)).toBeInTheDocument();
  });

  it("POSTs a new plan with every editable field after onChange handlers run", async () => {
    const u = userEvent.setup();
    const { onClose, onSaved } = renderDialog();

    await u.type(screen.getByLabelText(/^key$/i), "ultra");
    await u.type(screen.getByLabelText(/^name$/i), "Ultra");
    await u.clear(screen.getByLabelText(/^rank$/i));
    await u.type(screen.getByLabelText(/^rank$/i), "3");
    await u.type(screen.getByLabelText(/monthly — price/i), "199000");
    await u.type(screen.getByLabelText(/yearly — price/i), "1910000");
    await u.type(screen.getByLabelText(/^badge$/i), "Best");
    await u.type(screen.getByLabelText(/^description$/i), "All features");
    await u.clear(screen.getByLabelText(/^order$/i));
    await u.type(screen.getByLabelText(/^order$/i), "5");
    await u.click(screen.getByRole("switch", { name: /active/i }));

    await u.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
        (c) => c[0] === "/api/admin/plans",
      );
      expect(call).toBeTruthy();
      expect(call![1]).toEqual(
        expect.objectContaining({
          method: "POST",
          headers: { "Content-Type": "application/json" },
        }),
      );
      expect(JSON.parse(call![1].body)).toEqual({
        key: "ultra",
        name: "Ultra",
        rank: 3,
        prices: {
          MONTH: { amount: 199000 },
          QUARTER: { amount: null, showSaving: true, savingPct: null },
          YEAR: { amount: 1910000, showSaving: true, savingPct: null },
        },
        badge: "Best",
        description: "All features",
        order: 5,
        isActive: false,
      });
    });
    expect(onSaved).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });

  it("PATCHes an existing plan and maps blank optional strings to null", async () => {
    const u = userEvent.setup();
    const { onSaved } = renderDialog({ initial: plan() });

    await u.clear(screen.getByLabelText(/^badge$/i));
    await u.clear(screen.getByLabelText(/^description$/i));
    await u.clear(screen.getByLabelText(/monthly — price/i));
    await u.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
        (c) => c[0] === "/api/admin/plans/p1",
      );
      expect(call).toBeTruthy();
      expect(call![1].method).toBe("PATCH");
      expect(JSON.parse(call![1].body)).toEqual({
        name: "Premium",
        rank: 1,
        prices: {
          MONTH: { amount: null },
          QUARTER: { amount: null, showSaving: true, savingPct: null },
          YEAR: { amount: null, showSaving: true, savingPct: null },
        },
        badge: null,
        description: null,
        order: 2,
        isActive: true,
      });
    });
    expect(onSaved).toHaveBeenCalled();
  });

  it("shows a system toast when the API returns a non-ok body without JSON (tier 3)", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error("not json");
      },
    });
    const u = userEvent.setup();
    const { onClose, onSaved } = renderDialog({ initial: plan() });

    await u.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.getByText("Something went wrong.")).toBeInTheDocument());
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows a network toast when fetch throws (tier 3)", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("network"));
    const u = userEvent.setup();
    renderDialog({ initial: plan() });

    await u.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(screen.getByText("Network error. Please try again.")).toBeInTheDocument(),
    );
  });

  it("paints a server field error without a toast (tier 1)", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({
        success: false,
        error: "errors.field.unique",
        field: "key",
      }),
    });
    const u = userEvent.setup();
    renderDialog({ initial: plan() });
    await u.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/This value is already in use/i)).toBeInTheDocument();
    expect(screen.queryByText("Save failed")).not.toBeInTheDocument();
    expect(screen.queryByText("Something went wrong.")).not.toBeInTheDocument();
  });

  it("calls onClose from Cancel without saving", async () => {
    const u = userEvent.setup();
    const { onClose, onSaved } = renderDialog({ initial: plan() });

    await u.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onClose).toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("resets the form when reopened for create after an edit session", async () => {
    const { rerender } = renderDialog({ initial: plan() });
    expect(screen.getByLabelText(/^name$/i)).toHaveValue("Premium");

    rerender(
      withSnackbar(<PlanFormDialog open initial={null} onClose={vi.fn()} onSaved={vi.fn()} />),
    );

    expect(await screen.findByText("Add plan")).toBeInTheDocument();
    expect(screen.getByLabelText(/^name$/i)).toHaveValue("");
    expect(screen.getByLabelText(/^key$/i)).toHaveValue("");
    expect(screen.getByLabelText(/^key$/i)).toBeEnabled();
  });

  it("shows a spinner on Save while the request is in flight", async () => {
    let resolveSave!: (v: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            resolveSave = () =>
              resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
          }),
      ),
    );
    const u = userEvent.setup();
    renderDialog({ initial: plan() });
    await u.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveSave(undefined);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });
});
