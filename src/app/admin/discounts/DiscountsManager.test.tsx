import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { renderWithProviders as renderBase } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import DiscountsManager from "./DiscountsManager";
import type { DiscountData } from "./DiscountFormDialog";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

// DiscountFormDialog has its own dedicated test file — stub it here so this
// suite stays focused on DiscountsManager's own table/actions logic.
vi.mock("./DiscountFormDialog", () => ({
  default: ({ open, initial }: { open: boolean; initial: DiscountData | null }) =>
    open ? <div>form-dialog-open:{initial?.code ?? initial?.name ?? "new"}</div> : null,
}));

function renderWithProviders(ui: ReactElement) {
  return renderBase(<SnackbarProvider>{ui}</SnackbarProvider>);
}

function discount(overrides: Partial<DiscountData> = {}): DiscountData {
  return {
    id: "d1",
    kind: "CODE",
    code: "SUMMER24",
    name: "Summer sale",
    type: "PERCENT",
    value: 20,
    maxDiscountAmount: null,
    minOrderAmount: null,
    planKeys: [],
    intervals: [],
    startsAt: null,
    endsAt: null,
    maxRedemptions: null,
    maxRedemptionsPerUser: null,
    redemptionCount: 3,
    isActive: true,
    orderCount: 0,
    ...overrides,
  };
}

const plans = [{ key: "premium", name: "Premium" }];

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("DiscountsManager — table rendering", () => {
  it("shows an empty message when there are no discounts", () => {
    renderWithProviders(<DiscountsManager discounts={[]} plans={plans} />);
    expect(screen.getByText(/no discount codes yet/i)).toBeInTheDocument();
  });

  it("shows a CODE's literal code, and an AUTO kind chip instead of a code", () => {
    const { rerender } = renderWithProviders(
      <DiscountsManager discounts={[discount()]} plans={plans} />,
    );
    expect(screen.getByText("SUMMER24")).toBeInTheDocument();

    rerender(
      <SnackbarProvider>
        <DiscountsManager
          discounts={[discount({ kind: "AUTO", code: null, name: "Autumn special" })]}
          plans={plans}
        />
      </SnackbarProvider>,
    );
    expect(screen.queryByText("SUMMER24")).not.toBeInTheDocument();
    // "Auto campaign" is the kind chip label (admin.discounts.kindAuto); the
    // discount's own name renders separately underneath it.
    expect(screen.getByText("Auto campaign")).toBeInTheDocument();
    expect(screen.getByText("Autumn special")).toBeInTheDocument();
  });

  it("shows a PERCENT value with a max-cut caption when set", () => {
    renderWithProviders(
      <DiscountsManager
        discounts={[discount({ type: "PERCENT", value: 20, maxDiscountAmount: 50000 })]}
        plans={plans}
      />,
    );
    expect(screen.getByText("−20%")).toBeInTheDocument();
    expect(screen.getByText(/max/i)).toBeInTheDocument();
  });

  it("shows a formatted FIXED discount amount", () => {
    renderWithProviders(
      <DiscountsManager discounts={[discount({ type: "FIXED", value: 30000 })]} plans={plans} />,
    );
    expect(screen.getByText(/−30.000/)).toBeInTheDocument();
  });

  it("shows 'All plans' when scope is unrestricted, or chips when scoped", () => {
    const { rerender } = renderWithProviders(
      <DiscountsManager discounts={[discount()]} plans={plans} />,
    );
    expect(screen.getByText(/all plans/i)).toBeInTheDocument();

    rerender(
      <SnackbarProvider>
        <DiscountsManager
          discounts={[discount({ planKeys: ["premium"], intervals: ["MONTH"] })]}
          plans={plans}
        />
      </SnackbarProvider>,
    );
    expect(screen.getByText("Premium")).toBeInTheDocument();
    expect(screen.getByText(/monthly/i)).toBeInTheDocument();
  });

  it("shows a date range when a window is set, or 'No limit' otherwise", () => {
    const { rerender } = renderWithProviders(
      <DiscountsManager discounts={[discount()]} plans={plans} />,
    );
    expect(screen.getByText(/no limit/i)).toBeInTheDocument();

    rerender(
      <SnackbarProvider>
        <DiscountsManager
          discounts={[discount({ startsAt: "2026-08-01T00:00:00.000Z", endsAt: null })]}
          plans={plans}
        />
      </SnackbarProvider>,
    );
    expect(screen.getByText(/→ …/)).toBeInTheDocument();
  });

  it("shows redemption count over max (or ∞) and a per-user caption when set", () => {
    renderWithProviders(
      <DiscountsManager
        discounts={[discount({ redemptionCount: 3, maxRedemptions: 10, maxRedemptionsPerUser: 1 })]}
        plans={plans}
      />,
    );
    expect(screen.getByText("3 / 10")).toBeInTheDocument();
    expect(screen.getByText("1/user")).toBeInTheDocument();
  });

  it("shows ∞ for unlimited max redemptions", () => {
    renderWithProviders(
      <DiscountsManager discounts={[discount({ maxRedemptions: null })]} plans={plans} />,
    );
    expect(screen.getByText("3 / ∞")).toBeInTheDocument();
  });

  it("shows Active or Disabled status chips", () => {
    const { rerender } = renderWithProviders(
      <DiscountsManager discounts={[discount({ isActive: true })]} plans={plans} />,
    );
    expect(screen.getByText("Active")).toBeInTheDocument();

    rerender(
      <SnackbarProvider>
        <DiscountsManager discounts={[discount({ isActive: false })]} plans={plans} />
      </SnackbarProvider>,
    );
    expect(screen.getByText("Disabled")).toBeInTheDocument();
  });
});

describe("DiscountsManager — create/edit dialog", () => {
  it("opens the form dialog with no initial data via 'New discount'", async () => {
    const u = userEvent.setup();
    renderWithProviders(<DiscountsManager discounts={[]} plans={plans} />);
    await u.click(screen.getByRole("button", { name: /new discount/i }));
    expect(await screen.findByText("form-dialog-open:new")).toBeInTheDocument();
  });

  it("opens the form dialog pre-filled when Edit is clicked on a row", async () => {
    const u = userEvent.setup();
    renderWithProviders(<DiscountsManager discounts={[discount()]} plans={plans} />);
    await u.click(
      screen.getByRole("button", { name: /actions for.*SUMMER24|thao tác cho.*SUMMER24/i }),
    );
    await u.click(screen.getByRole("menuitem", { name: /^edit$/i }));
    expect(await screen.findByText("form-dialog-open:SUMMER24")).toBeInTheDocument();
  });
});

describe("DiscountsManager — delete flow", () => {
  it("hides the delete button for a discount already used by orders", async () => {
    const u = userEvent.setup();
    renderWithProviders(
      <DiscountsManager discounts={[discount({ orderCount: 5 })]} plans={plans} />,
    );
    await u.click(
      screen.getByRole("button", { name: /actions for.*SUMMER24|thao tác cho.*SUMMER24/i }),
    );
    expect(screen.queryByRole("menuitem", { name: /^delete$/i })).not.toBeInTheDocument();
  });

  it("opens a confirmation dialog and deletes on confirm, then refreshes", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    } as Response);
    const u = userEvent.setup();
    renderWithProviders(<DiscountsManager discounts={[discount()]} plans={plans} />);
    await u.click(
      screen.getByRole("button", { name: /actions for.*SUMMER24|thao tác cho.*SUMMER24/i }),
    );
    await u.click(screen.getByRole("menuitem", { name: /^delete$/i }));
    expect(await screen.findByText(/delete code SUMMER24/i)).toBeInTheDocument();

    await u.click(screen.getAllByRole("button", { name: /^delete$/i }).slice(-1)[0]);

    expect(fetch).toHaveBeenCalledWith("/api/admin/discounts/d1", { method: "DELETE" });
    expect(await screen.findByText(/discount deleted/i)).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });

  it("cancels without calling delete", async () => {
    const u = userEvent.setup();
    renderWithProviders(<DiscountsManager discounts={[discount()]} plans={plans} />);
    await u.click(
      screen.getByRole("button", { name: /actions for.*SUMMER24|thao tác cho.*SUMMER24/i }),
    );
    await u.click(screen.getByRole("menuitem", { name: /^delete$/i }));
    await u.click(screen.getByRole("button", { name: /cancel/i }));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("shows a specific in-use error when the API rejects the delete for that reason", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "DISCOUNT_IN_USE" }),
    } as Response);
    const u = userEvent.setup();
    renderWithProviders(<DiscountsManager discounts={[discount()]} plans={plans} />);
    await u.click(
      screen.getByRole("button", { name: /actions for.*SUMMER24|thao tác cho.*SUMMER24/i }),
    );
    await u.click(screen.getByRole("menuitem", { name: /^delete$/i }));
    await u.click(screen.getAllByRole("button", { name: /^delete$/i }).slice(-1)[0]);
    expect(await screen.findByText(/has been used by orders/i)).toBeInTheDocument();
  });

  it("shows a generic delete-failed message for any other error", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "SOMETHING_ELSE" }),
    } as Response);
    const u = userEvent.setup();
    renderWithProviders(<DiscountsManager discounts={[discount()]} plans={plans} />);
    await u.click(
      screen.getByRole("button", { name: /actions for.*SUMMER24|thao tác cho.*SUMMER24/i }),
    );
    await u.click(screen.getByRole("menuitem", { name: /^delete$/i }));
    await u.click(screen.getAllByRole("button", { name: /^delete$/i }).slice(-1)[0]);
    expect(await screen.findByText(/delete failed/i)).toBeInTheDocument();
  });

  it("shows an authorization error in the action banner", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ success: false, error: "Only administrators can delete discounts." }),
    } as Response);
    const u = userEvent.setup();
    renderWithProviders(<DiscountsManager discounts={[discount()]} plans={plans} />);
    await u.click(
      screen.getByRole("button", { name: /actions for.*SUMMER24|thao tác cho.*SUMMER24/i }),
    );
    await u.click(screen.getByRole("menuitem", { name: /^delete$/i }));
    await u.click(screen.getAllByRole("button", { name: /^delete$/i }).slice(-1)[0]);
    expect(
      await screen.findByText("Only administrators can delete discounts."),
    ).toBeInTheDocument();
  });

  // Spec §9b step 4 (D-321): the generic placeholder yields to DELETE's message.
  it("routes a 500 delete failure to the system snackbar", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ success: false, error: "errors.generic" }),
    } as Response);
    const u = userEvent.setup();
    renderWithProviders(<DiscountsManager discounts={[discount()]} plans={plans} />);
    await u.click(
      screen.getByRole("button", { name: /actions for.*SUMMER24|thao tác cho.*SUMMER24/i }),
    );
    await u.click(screen.getByRole("menuitem", { name: /^delete$/i }));
    await u.click(screen.getAllByRole("button", { name: /^delete$/i }).slice(-1)[0]);
    expect(await screen.findByText("Delete failed")).toBeInTheDocument();
  });

  it("renders inside ModernAppPage (single main[data-app-page=list], h1)", () => {
    const { container } = renderWithProviders(
      <DiscountsManager discounts={[discount()]} plans={plans} />,
    );
    expect(container.querySelectorAll('main[data-app-page="list"]')).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Discounts");
  });
});
