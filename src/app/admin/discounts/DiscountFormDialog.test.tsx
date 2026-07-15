import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import DiscountFormDialog, { type DiscountData, type PlanOption } from "./DiscountFormDialog";

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

const plans: PlanOption[] = [
  { key: "premium", name: "Premium" },
  { key: "ultra", name: "Ultra" },
];

function discount(overrides: Partial<DiscountData> = {}): DiscountData {
  return {
    id: "d1",
    kind: "CODE",
    code: "SAVE20",
    name: "Save 20",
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
    redemptionCount: 0,
    isActive: true,
    orderCount: 0,
    ...overrides,
  };
}

function renderDialog(props: Partial<Parameters<typeof DiscountFormDialog>[0]> = {}) {
  const onClose = props.onClose ?? vi.fn();
  const onSaved = props.onSaved ?? vi.fn();
  const utils = renderWithProviders(
    withSnackbar(
      <DiscountFormDialog
        open={props.open ?? true}
        initial={props.initial ?? null}
        plans={props.plans ?? plans}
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

describe("DiscountFormDialog", () => {
  it("renders the create form with the code field visible for CODE kind", () => {
    renderDialog();
    expect(screen.getByText("New discount")).toBeInTheDocument();
    expect(screen.getByLabelText(/code \(typed by the buyer/i)).toBeInTheDocument();
  });

  it("hides the code field and disables save until required fields are set for AUTO kind", async () => {
    const u = userEvent.setup();
    renderDialog();
    await u.click(screen.getByLabelText("Mechanism"));
    await u.click(await screen.findByRole("option", { name: "Auto campaign" }));
    expect(screen.queryByLabelText(/code \(typed by the buyer/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("disables the Save button when the code is too short", async () => {
    const u = userEvent.setup();
    renderDialog();
    await u.type(screen.getByLabelText(/code \(typed by the buyer/i), "AB");
    await u.type(screen.getByLabelText(/internal name/i), "Test");
    await u.type(screen.getByLabelText(/^value$/i), "10");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("creates a new CODE discount via POST", async () => {
    const u = userEvent.setup();
    const { onSaved, onClose } = renderDialog();
    await u.type(screen.getByLabelText(/code \(typed by the buyer/i), "welcome10");
    await u.type(screen.getByLabelText(/internal name/i), "Welcome 10");
    const valueField = screen.getByLabelText(/^value$/i);
    await u.clear(valueField);
    await u.type(valueField, "10");
    await u.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/discounts",
        expect.objectContaining({ method: "POST" }),
      );
    });
    const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(call[1].body);
    expect(body).toMatchObject({
      kind: "CODE",
      code: "WELCOME10",
      name: "Welcome 10",
      type: "PERCENT",
      value: 10,
    });
    expect(onSaved).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("rejects a percent value over 99", async () => {
    const u = userEvent.setup();
    renderDialog();
    await u.type(screen.getByLabelText(/code \(typed by the buyer/i), "welcome10");
    await u.type(screen.getByLabelText(/internal name/i), "Welcome 10");
    const valueField = screen.getByLabelText(/^value$/i);
    await u.clear(valueField);
    await u.type(valueField, "150");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("switches to FIXED type and hides the max-discount field", async () => {
    const u = userEvent.setup();
    renderDialog();
    expect(screen.getByLabelText(/maximum discount/i)).toBeInTheDocument();
    await u.click(screen.getByLabelText("Discount type"));
    await u.click(await screen.findByRole("option", { name: "Fixed amount (đ)" }));
    expect(screen.queryByLabelText(/maximum discount/i)).not.toBeInTheDocument();
  });

  it("toggles plan-scope chips", async () => {
    const u = userEvent.setup();
    renderDialog();
    const premiumChip = screen.getByText("Premium");
    await u.click(premiumChip);
    // Clicking again should untoggle without throwing.
    await u.click(premiumChip);
    expect(premiumChip).toBeInTheDocument();
  });

  it("edits an existing discount, locking the kind field and pre-filling values", async () => {
    const u = userEvent.setup();
    renderDialog({ initial: discount() });
    expect(screen.getByText("Edit discount")).toBeInTheDocument();
    expect(screen.getByLabelText("Mechanism")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByLabelText(/code \(typed by the buyer/i)).toHaveValue("SAVE20");
    expect(screen.getByLabelText(/internal name/i)).toHaveValue("Save 20");

    await u.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/discounts/d1",
        expect.objectContaining({ method: "PATCH" }),
      );
    });
  });

  it("shows an error snackbar when save fails", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      json: async () => ({ success: false }),
    });
    const u = userEvent.setup();
    renderDialog({ initial: discount() });
    await u.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
  });
});
