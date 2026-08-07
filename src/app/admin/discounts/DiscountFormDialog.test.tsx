import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import DiscountFormDialog, { type DiscountData, type PlanOption } from "./DiscountFormDialog";

// The real ModernDateTimePicker is a full popover calendar/time-wheel widget;
// swap it for a plain input (same pattern as LiveSessionsPanel.branches.test.tsx)
// so date branches (startsAt/endsAt set + onChange) are exercised deterministically.
vi.mock("@/components/ModernDateTimePicker", () => ({
  default: ({
    label,
    value,
    onChange,
    id,
    helperText,
    error,
  }: {
    label?: string;
    value?: Date | null;
    onChange?: (v: Date | null) => void;
    id?: string;
    helperText?: string;
    error?: boolean;
  }) => (
    <div>
      <input
        id={id}
        aria-label={typeof label === "string" ? label : "date"}
        aria-invalid={error || undefined}
        value={value && !isNaN(new Date(value).getTime()) ? new Date(value).toISOString() : ""}
        onChange={(e) => {
          const v = e.target.value;
          onChange?.(v ? new Date(v) : null);
        }}
      />
      {helperText ? <span>{helperText}</span> : null}
    </div>
  ),
}));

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

  it("keeps Save enabled for AUTO and paints required-field errors on submit", async () => {
    const u = userEvent.setup();
    renderDialog();
    await u.click(screen.getByLabelText("Mechanism"));
    await u.click(await screen.findByRole("option", { name: "Auto campaign" }));
    expect(screen.queryByLabelText(/code \(typed by the buyer/i)).not.toBeInTheDocument();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeEnabled();
    await u.click(save);
    expect(await screen.findByText("This field is required.")).toBeInTheDocument();
  });

  it("paints a code-field error on submit when the code is too short (Save stays enabled)", async () => {
    const u = userEvent.setup();
    renderDialog();
    await u.type(screen.getByLabelText(/code \(typed by the buyer/i), "AB");
    await u.type(screen.getByLabelText(/internal name/i), "Test");
    await u.type(screen.getByLabelText(/^value$/i), "10");
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeEnabled();
    await u.click(save);
    expect(await screen.findByText(/Discount code needs 4–32 characters/i)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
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

  it("paints a value-field error when percent is over 99 (Save stays enabled)", async () => {
    const u = userEvent.setup();
    renderDialog();
    await u.type(screen.getByLabelText(/code \(typed by the buyer/i), "welcome10");
    await u.type(screen.getByLabelText(/internal name/i), "Welcome 10");
    const valueField = screen.getByLabelText(/^value$/i);
    await u.clear(valueField);
    await u.type(valueField, "150");
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeEnabled();
    await u.click(save);
    expect(
      await screen.findByText(/Percent discount must be between 1 and 99/i),
    ).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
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

  it("shows a system toast on unparseable error body (tier 3), not a field toast for validation", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error("not json");
      },
    });
    const u = userEvent.setup();
    renderDialog({ initial: discount() });
    await u.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("paints a field error from the server without a toast (tier 1)", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({
        success: false,
        error: "errors.field.unique",
        field: "code",
      }),
    });
    const u = userEvent.setup();
    renderDialog({ initial: discount() });
    await u.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/This value is already in use/i)).toBeInTheDocument();
    expect(screen.queryByText("Save failed")).not.toBeInTheDocument();
    expect(screen.queryByText("Something went wrong.")).not.toBeInTheDocument();
  });

  it("pre-fills every optional field (and hides the code field) when editing an AUTO campaign", () => {
    renderDialog({
      initial: discount({
        kind: "AUTO",
        code: null,
        maxDiscountAmount: 5000,
        minOrderAmount: 10000,
        startsAt: "2026-08-01T00:00:00.000Z",
        endsAt: "2026-09-01T00:00:00.000Z",
        maxRedemptions: 100,
        maxRedemptionsPerUser: 2,
      }),
    });
    expect(screen.queryByLabelText(/code \(typed by the buyer/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/maximum discount/i)).toHaveValue(5000);
    expect(screen.getByLabelText(/minimum order/i)).toHaveValue(10000);
    expect(screen.getByLabelText(/max total uses/i)).toHaveValue(100);
    expect(screen.getByLabelText(/max uses per user/i)).toHaveValue(2);
    expect(screen.getByLabelText("Starts")).toHaveValue("2026-08-01T00:00:00.000Z");
    expect(screen.getByLabelText("Ends")).toHaveValue("2026-09-01T00:00:00.000Z");
  });

  it("does not populate the form while the dialog is closed (open=false)", () => {
    renderDialog({ open: false, initial: discount() });
    // ModernDialog still mounts its content in the DOM even while closed
    // (MUI Dialog keeps it hidden), but the effect's early return is what we're
    // proving executes without throwing.
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("saves a newly-created AUTO campaign without a code field in the payload", async () => {
    const u = userEvent.setup();
    renderDialog();
    await u.click(screen.getByLabelText("Mechanism"));
    await u.click(await screen.findByRole("option", { name: "Auto campaign" }));
    await u.type(screen.getByLabelText(/internal name/i), "Flash sale");
    const valueField = screen.getByLabelText(/^value$/i);
    await u.clear(valueField);
    await u.type(valueField, "15");
    await u.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/discounts",
        expect.objectContaining({ method: "POST" }),
      );
    });
    const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(call[1].body);
    expect(body.kind).toBe("AUTO");
    expect(body).not.toHaveProperty("code");
  });

  it("saves a FIXED-type discount carrying null maxDiscountAmount plus every optional numeric/date/interval field", async () => {
    const u = userEvent.setup();
    renderDialog();
    await u.type(screen.getByLabelText(/code \(typed by the buyer/i), "bigsale");
    await u.type(screen.getByLabelText(/internal name/i), "Big Sale");
    const valueField = screen.getByLabelText(/^value$/i);
    await u.clear(valueField);
    await u.type(valueField, "150");

    // Switch to FIXED — this also hides/forces maxDiscountAmount to null.
    await u.click(screen.getByLabelText("Discount type"));
    await u.click(await screen.findByRole("option", { name: "Fixed amount (đ)" }));

    fireEvent.change(screen.getByLabelText(/minimum order/i), { target: { value: "20000" } });
    fireEvent.change(screen.getByLabelText(/max total uses/i), { target: { value: "500" } });
    fireEvent.change(screen.getByLabelText(/max uses per user/i), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Starts"), {
      target: { value: "2026-08-01T00:00:00.000Z" },
    });
    fireEvent.change(screen.getByLabelText("Ends"), {
      target: { value: "2026-09-01T00:00:00.000Z" },
    });

    // Toggle the Monthly interval chip on.
    await u.click(screen.getByText("Monthly"));
    // Toggle isActive off.
    await u.click(screen.getByRole("switch"));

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
      type: "FIXED",
      value: 150,
      maxDiscountAmount: null,
      minOrderAmount: 20000,
      maxRedemptions: 500,
      maxRedemptionsPerUser: 3,
      intervals: ["MONTH"],
      isActive: false,
    });
    expect(body.startsAt).toBe("2026-08-01T00:00:00.000Z");
    expect(body.endsAt).toBe("2026-09-01T00:00:00.000Z");
  });

  it("allows a FIXED-type value over 99 (the <=99 cap only applies to PERCENT)", async () => {
    const u = userEvent.setup();
    renderDialog();
    await u.type(screen.getByLabelText(/code \(typed by the buyer/i), "welcome10");
    await u.type(screen.getByLabelText(/internal name/i), "Welcome");
    await u.click(screen.getByLabelText("Discount type"));
    await u.click(await screen.findByRole("option", { name: "Fixed amount (đ)" }));
    const valueField = screen.getByLabelText(/^value$/i);
    await u.clear(valueField);
    await u.type(valueField, "150");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("saves a PERCENT discount with a typed maxDiscountAmount cap", async () => {
    const u = userEvent.setup();
    renderDialog();
    await u.type(screen.getByLabelText(/code \(typed by the buyer/i), "capped10");
    await u.type(screen.getByLabelText(/internal name/i), "Capped 10");
    const valueField = screen.getByLabelText(/^value$/i);
    await u.clear(valueField);
    await u.type(valueField, "10");
    fireEvent.change(screen.getByLabelText(/maximum discount/i), { target: { value: "50000" } });
    await u.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/discounts",
        expect.objectContaining({ method: "POST" }),
      );
    });
    const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(call[1].body);
    expect(body.maxDiscountAmount).toBe(50000);
  });

  // Bug: helper text says "leave empty if not applicable", but typing 0 was sent as
  // number 0 and rejected by minOrderAmount.min(1). 0 and blank mean the same
  // intent — no minimum — so the client must send null (owner: option b).
  // Same rule for every "leave blank = unlimited" field on this form.
  it("sends null for every unlimited-hint field when the admin types 0", async () => {
    const u = userEvent.setup();
    renderDialog({ initial: discount() });
    fireEvent.change(screen.getByLabelText(/minimum order/i), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText(/maximum discount/i), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText(/max total uses/i), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText(/max uses per user/i), { target: { value: "0" } });
    await u.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/discounts/d1",
        expect.objectContaining({ method: "PATCH" }),
      );
    });
    const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(call[1].body);
    expect(body.minOrderAmount).toBeNull();
    expect(body.maxDiscountAmount).toBeNull();
    expect(body.maxRedemptions).toBeNull();
    expect(body.maxRedemptionsPerUser).toBeNull();
  });

  it("paints endsAt with the resolved i18n message (not the generic validation fallback)", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({
        success: false,
        error: "errors.validation",
        fields: { endsAt: "errors.field.endsAtAfterStarts" },
      }),
    });
    const u = userEvent.setup();
    renderDialog({ initial: discount() });
    await u.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/End date must be after the start date/i)).toBeInTheDocument();
    expect(screen.queryByText("Invalid data.")).not.toBeInTheDocument();
  });

  it("clears startsAt/endsAt back to null when the date picker reports an empty value", () => {
    renderDialog({
      initial: discount({
        startsAt: "2026-08-01T00:00:00.000Z",
        endsAt: "2026-09-01T00:00:00.000Z",
      }),
    });
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Ends"), { target: { value: "" } });
    expect(screen.getByLabelText("Starts")).toHaveValue("");
    expect(screen.getByLabelText("Ends")).toHaveValue("");
  });

  it("paints a value-field error for a non-integer value on submit (Save stays enabled)", async () => {
    const u = userEvent.setup();
    renderDialog();
    await u.type(screen.getByLabelText(/code \(typed by the buyer/i), "welcome10");
    await u.type(screen.getByLabelText(/internal name/i), "Welcome");
    const valueField = screen.getByLabelText(/^value$/i);
    await u.clear(valueField);
    await u.type(valueField, "10.5");
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeEnabled();
    await u.click(save);
    expect(
      await screen.findByText(/Discount value must be a whole number of 1 or more/i),
    ).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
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
    renderDialog({ initial: discount() });
    await u.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveSave(undefined);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });
});
