import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import PlansManager, { type FeatureRow } from "./PlansManager";
import type { PlanData } from "./PlanFormDialog";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh, back: vi.fn() }),
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function plan(overrides: Partial<PlanData> = {}): PlanData {
  return {
    id: "p1",
    key: "free",
    name: "Free",
    rank: 0,
    description: null,
    prices: [],
    badge: null,
    order: 0,
    isActive: true,
    ...overrides,
  };
}

// A small DB row set covering boolean + number types, keyed to real registry
// keys (matrixData only includes a row when its key exists in
// FEATURE_REGISTRY) — kept small so the matrix doesn't balloon to all ~25
// registry features per test.
const DEFAULT_FEATURES: FeatureRow[] = [
  { id: "f1", key: "rich_editor_math", valueType: "boolean", enumOptions: [], unit: null },
  { id: "f2", key: "device_limit", valueType: "number", enumOptions: [], unit: "device" },
];

function renderPanel(props: Partial<Parameters<typeof PlansManager>[0]> = {}) {
  const plans = props.plans ?? [
    plan(),
    plan({ id: "p2", key: "premium", name: "Premium", rank: 1 }),
  ];
  const features = props.features ?? DEFAULT_FEATURES;
  return renderWithProviders(
    withSnackbar(
      <PlansManager
        plans={plans}
        features={features}
        enabledCells={props.enabledCells ?? []}
        cellValues={props.cellValues ?? {}}
      />,
    ),
  );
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

describe("PlansManager", () => {
  it("renders the plans table and the feature matrix", () => {
    renderPanel();
    // "Free" is ambiguous (plan name AND the $0 price both render as "Free"
    // in the same row), so scope to the row's first cell (the name column).
    // "Premium" is likewise ambiguous — the plan name also reappears as a
    // feature-matrix column header — so use getAllByText there too.
    const rows = screen.getAllByRole("row");
    const nameCell = within(rows[1]).getAllByRole("cell")[0];
    expect(within(nameCell).getByText("Free")).toBeInTheDocument();
    expect(screen.getAllByText("Premium").length).toBeGreaterThan(0);
    expect(screen.getByText("Feature matrix")).toBeInTheDocument();
    // No add/edit/delete-FEATURE controls should exist (CLAUDE.md invariant):
    // only the plan-level "Add plan" button and per-plan edit/delete icons.
    expect(screen.queryByText("Add feature")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add feature" })).not.toBeInTheDocument();
  });

  it("shows an empty plans message when there are no plans", () => {
    renderPanel({ plans: [] });
    expect(screen.getByText("No plans yet.")).toBeInTheDocument();
  });

  it("opens the new-plan dialog and creates a plan", async () => {
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Add plan" }));
    // Dialog opened — fill required fields and save.
    await u.type(await screen.findByLabelText(/key/i), "ultra");
    await u.type(screen.getByLabelText(/^name$/i), "Ultra");
    await u.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/plans",
        expect.objectContaining({ method: "POST" }),
      );
    });
  }, 15000);

  it("edits an existing plan via the pencil icon", async () => {
    const u = userEvent.setup();
    renderPanel();
    const moreBtns = screen.getAllByRole("button", { name: /actions for.*|thao tác cho.*/i });
    await u.click(moreBtns[0]);
    await u.click(screen.getByRole("menuitem", { name: /edit|sửa/i }));
    expect(await screen.findByLabelText(/^name$/i)).toHaveValue("Free");
    await u.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/plans/p1",
        expect.objectContaining({ method: "PATCH" }),
      );
    });
  }, 15000);

  it("row menu edit opens the plan dialog", async () => {
    const u = userEvent.setup();
    renderPanel();
    const moreBtn = screen.getByRole("button", {
      name: /actions for.*free|thao tác cho.*free/i,
    });
    await u.click(moreBtn);
    const editItem = screen.getByRole("menuitem", { name: /edit|sửa/i });
    await u.click(editItem);
    expect(await screen.findByLabelText(/^name$/i)).toHaveValue("Free");
  });

  it("delete asks confirmation", async () => {
    const u = userEvent.setup();
    renderPanel();
    const moreBtn = screen.getByRole("button", {
      name: /actions for.*free|thao tác cho.*free/i,
    });
    await u.click(moreBtn);
    const deleteItem = screen.getByRole("menuitem", { name: /delete|xoá/i });
    await u.click(deleteItem);

    // Hộp xác nhận hiện, CHƯA gọi DELETE
    expect(
      await screen.findByText("Delete this plan? Its feature assignments are removed too."),
    ).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalledWith(
      "/api/admin/plans/p1",
      expect.objectContaining({ method: "DELETE" }),
    );

    // Xác nhận ⇒ DELETE /api/admin/plans/<id>
    const dialog = screen.getByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/plans/p1",
        expect.objectContaining({ method: "DELETE" }),
      );
    });
  });

  it("deletes a plan after confirming", async () => {
    const u = userEvent.setup();
    renderPanel();
    const moreBtns = screen.getAllByRole("button", { name: /actions for.*|thao tác cho.*/i });
    await u.click(moreBtns[0]);
    await u.click(screen.getByRole("menuitem", { name: /delete|xoá/i }));
    expect(
      await screen.findByText("Delete this plan? Its feature assignments are removed too."),
    ).toBeInTheDocument();
    // Dialog's own confirm button (background is aria-hidden while open).
    const dialog = screen.getByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/plans/p1",
        expect.objectContaining({ method: "DELETE" }),
      );
    });
    expect(refresh).toHaveBeenCalled();
  }, 15000);

  it("toggles a boolean feature cell for a plan", async () => {
    const u = userEvent.setup();
    const features: FeatureRow[] = [
      { id: "f1", key: "rich_editor_math", valueType: "boolean", enumOptions: [], unit: null },
    ];
    renderPanel({ features, enabledCells: [] });
    const toggles = screen.getAllByRole("switch");
    await u.click(toggles[0]);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/plan-features",
        expect.objectContaining({ method: "PUT" }),
      );
    });
    const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
      (c) => c[0] === "/api/admin/plan-features",
    );
    const body = JSON.parse(call![1].body);
    expect(body).toEqual({ planId: "p1", featureId: "f1", enabled: true });
  });

  it("shows a spinner next to the toggle while a boolean cell save is in flight", async () => {
    let resolveSave!: (v: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            resolveSave = () => resolve({ ok: true, json: async () => ({ success: true }) });
          }),
      ),
    );
    const u = userEvent.setup();
    const features: FeatureRow[] = [
      { id: "f1", key: "rich_editor_math", valueType: "boolean", enumOptions: [], unit: null },
    ];
    renderPanel({ features, enabledCells: [] });
    const toggle = screen.getAllByRole("switch")[0];
    await u.click(toggle);

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveSave(undefined);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });

  it("rolls back a boolean toggle and shows a system error for an invalid error body", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ success: false }),
    });
    const u = userEvent.setup();
    const features: FeatureRow[] = [
      { id: "f1", key: "rich_editor_math", valueType: "boolean", enumOptions: [], unit: null },
    ];
    renderPanel({ features, enabledCells: [] });
    const toggle = screen.getAllByRole("switch")[0];
    await u.click(toggle);

    await waitFor(() => expect(screen.getByText("Save failed")).toBeInTheDocument());
    expect(toggle).not.toBeChecked();
  });

  it("edits a number feature cell on blur", async () => {
    const u = userEvent.setup();
    const features: FeatureRow[] = [
      { id: "f1", key: "device_limit", valueType: "number", enumOptions: [], unit: "device" },
    ];
    renderPanel({ features, cellValues: { "p1:f1": "2" } });
    const input = screen.getAllByDisplayValue("2")[0];
    await u.clear(input);
    await u.type(input, "5");
    await u.tab();

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/plan-features",
        expect.objectContaining({ method: "PUT" }),
      );
    });
    const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
      (c) => c[0] === "/api/admin/plan-features",
    );
    const body = JSON.parse(call![1].body);
    expect(body).toEqual({ planId: "p1", featureId: "f1", enabled: true, value: "5" });
  });

  it("shows a spinner on the delete-confirm button while the DELETE is in flight", async () => {
    const u = userEvent.setup();
    let resolveDelete!: (v: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            resolveDelete = () =>
              resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
          }),
      ),
    );
    renderPanel();
    const moreBtns = screen.getAllByRole("button", { name: /actions for.*|thao tác cho.*/i });
    await u.click(moreBtns[0]);
    await u.click(screen.getByRole("menuitem", { name: /delete|xoá/i }));
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await within(dialog).findByRole("progressbar")).toBeInTheDocument();
    resolveDelete(undefined);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  }, 15000);

  it("cancels the delete-confirm dialog without deleting anything", async () => {
    const u = userEvent.setup();
    renderPanel();
    const moreBtns = screen.getAllByRole("button", { name: /actions for.*|thao tác cho.*/i });
    await u.click(moreBtns[0]);
    await u.click(screen.getByRole("menuitem", { name: /delete|xoá/i }));
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetch).not.toHaveBeenCalledWith(
      "/api/admin/plans/p1",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  // The stub sends no `status` and no `error`, so it lands in tier 3 — worth
  // keeping, but it is NOT the real 400/409 path, which the two tests after it
  // cover (D-321 / F5).
  it("shows a system snackbar and does not close the dialog for an invalid delete error body", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ success: false }),
    });
    const u = userEvent.setup();
    renderPanel();
    const moreBtns = screen.getAllByRole("button", { name: /actions for.*|thao tác cho.*/i });
    await u.click(moreBtns[0]);
    await u.click(screen.getByRole("menuitem", { name: /delete|xoá/i }));
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Delete" }));

    // Spec §9b step 4: contextual fallback, and DELETE's own — not "Save failed".
    await waitFor(() => expect(screen.getByText("Delete failed")).toBeInTheDocument());
    expect(refresh).not.toHaveBeenCalled();
  });

  it("shows a 409 delete refusal in the banner and keeps the dialog open", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ success: false, error: "This plan still has active subscribers." }),
    });
    const u = userEvent.setup();
    renderPanel();
    const moreBtns = screen.getAllByRole("button", { name: /actions for.*|thao tác cho.*/i });
    await u.click(moreBtns[0]);
    await u.click(screen.getByRole("menuitem", { name: /delete|xoá/i }));
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Delete" }));

    // Server prose is written for the user — never swapped for a fallback (§9b).
    expect(await screen.findByText("This plan still has active subscribers.")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("shows the translated errors.plan.inUse message when DELETE returns 409", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ success: false, error: "errors.plan.inUse" }),
    });
    const u = userEvent.setup();
    renderPanel();
    const moreBtns = screen.getAllByRole("button", { name: /actions for.*|thao tác cho.*/i });
    await u.click(moreBtns[0]);
    await u.click(screen.getByRole("menuitem", { name: /delete|xoá/i }));
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(
      await screen.findByText(
        "This plan has users or orders and cannot be deleted. Turn it off to stop selling it.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("errors.plan.inUse")).not.toBeInTheDocument();
    expect(screen.queryByText("Delete failed")).not.toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("falls back to the DELETE message for a 400 domain code it cannot translate", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ success: false, error: "PLAN_HAS_ACTIVE_ORDERS" }),
    });
    const u = userEvent.setup();
    renderPanel();
    const moreBtns = screen.getAllByRole("button", { name: /actions for.*|thao tác cho.*/i });
    await u.click(moreBtns[0]);
    await u.click(screen.getByRole("menuitem", { name: /delete|xoá/i }));
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("Delete failed")).toBeInTheDocument();
    // The raw machine token must never reach the screen.
    expect(screen.queryByText("PLAN_HAS_ACTIVE_ORDERS")).not.toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("renders the plan's real price (not the free label) when a term is sold", () => {
    renderPanel({
      plans: [
        plan({
          prices: [
            { interval: "MONTH", amount: 99000, isActive: true, savingPct: null, showSaving: true },
          ],
        }),
      ],
    });
    const rows = screen.getAllByRole("row");
    const priceCell = within(rows[1]).getAllByRole("cell")[2];
    expect(priceCell).toHaveTextContent(/99[.,]?000/);
  });

  it("lists every term the plan sells, and hides the ones it does not (D-284)", () => {
    renderPanel({
      plans: [
        plan({
          prices: [
            { interval: "MONTH", amount: 99000, isActive: true, savingPct: null, showSaving: true },
            {
              interval: "QUARTER",
              amount: 267000,
              isActive: true,
              savingPct: null,
              showSaving: true,
            },
            // Deactivated: the plan stopped selling the yearly term.
            {
              interval: "YEAR",
              amount: 950000,
              isActive: false,
              savingPct: null,
              showSaving: true,
            },
          ],
        }),
      ],
    });
    const priceCell = within(screen.getAllByRole("row")[1]).getAllByRole("cell")[2];
    expect(priceCell).toHaveTextContent(/99[.,]?000/);
    expect(priceCell).toHaveTextContent(/267[.,]?000/);
    expect(priceCell).not.toHaveTextContent(/950[.,]?000/);
  });

  it("shows an Inactive chip for a plan that is not active", () => {
    renderPanel({ plans: [plan({ isActive: false })] });
    expect(screen.getByText("Inactive")).toBeInTheDocument();
    expect(screen.queryByText("Active")).not.toBeInTheDocument();
  });

  it("toggles a boolean feature cell OFF for a plan that already has it enabled", async () => {
    const u = userEvent.setup();
    const features: FeatureRow[] = [
      { id: "f1", key: "rich_editor_math", valueType: "boolean", enumOptions: [], unit: null },
    ];
    renderPanel({ features, enabledCells: ["p1:f1"] });
    const toggle = screen.getAllByRole("switch")[0];
    expect(toggle).toBeChecked();
    await u.click(toggle);

    await waitFor(() => {
      const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
        (c) => c[0] === "/api/admin/plan-features",
      );
      expect(call).toBeTruthy();
      expect(JSON.parse(call![1].body)).toEqual({ planId: "p1", featureId: "f1", enabled: false });
    });
    expect(toggle).not.toBeChecked();
  });

  it("rolls back an OFF toggle to checked again on an invalid error body", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ success: false }),
    });
    const u = userEvent.setup();
    const features: FeatureRow[] = [
      { id: "f1", key: "rich_editor_math", valueType: "boolean", enumOptions: [], unit: null },
    ];
    renderPanel({ features, enabledCells: ["p1:f1"] });
    const toggle = screen.getAllByRole("switch")[0];
    expect(toggle).toBeChecked();
    await u.click(toggle);

    await waitFor(() => expect(screen.getByText("Save failed")).toBeInTheDocument());
    expect(toggle).toBeChecked();
  });

  it("clears a number feature cell's value (blur to empty) to fall back to inherit", async () => {
    const u = userEvent.setup();
    const features: FeatureRow[] = [
      { id: "f1", key: "device_limit", valueType: "number", enumOptions: [], unit: "device" },
    ];
    renderPanel({ features, cellValues: { "p1:f1": "2" } });
    const input = screen.getAllByDisplayValue("2")[0];
    await u.clear(input);
    await u.tab();

    await waitFor(() => {
      const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
        (c) => c[0] === "/api/admin/plan-features",
      );
      expect(call).toBeTruthy();
      expect(JSON.parse(call![1].body)).toEqual({
        planId: "p1",
        featureId: "f1",
        enabled: false,
        value: null,
      });
    });
  });

  it("shows a system snackbar for an invalid number/enum save error body", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ success: false }),
    });
    const u = userEvent.setup();
    const features: FeatureRow[] = [
      { id: "f1", key: "device_limit", valueType: "number", enumOptions: [], unit: "device" },
    ];
    renderPanel({ features, cellValues: { "p1:f1": "2" } });
    const input = screen.getAllByDisplayValue("2")[0];
    await u.clear(input);
    await u.type(input, "5");
    await u.tab();

    await waitFor(() => expect(screen.getByText("Save failed")).toBeInTheDocument());
  });

  it("shows an authorization error in the action banner", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ success: false, error: "Only administrators can change plan values." }),
    });
    const u = userEvent.setup();
    renderPanel({
      features: [
        { id: "f1", key: "rich_editor_math", valueType: "boolean", enumOptions: [], unit: null },
      ],
    });
    await u.click(screen.getAllByRole("switch")[0]);

    expect(
      await screen.findByText("Only administrators can change plan values."),
    ).toBeInTheDocument();
  });

  it("routes a 500 action failure to the system snackbar", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ success: false, error: "errors.generic" }),
    });
    const u = userEvent.setup();
    renderPanel({
      features: [
        { id: "f1", key: "rich_editor_math", valueType: "boolean", enumOptions: [], unit: null },
      ],
    });
    await u.click(screen.getAllByRole("switch")[0]);

    expect(await screen.findByText("Save failed")).toBeInTheDocument();
  });

  it("edits an enum feature cell via select", async () => {
    // Render decisions are driven purely by the passed-in FeatureRow.valueType
    // (not the registry's own type for that key) — matrixData only needs the
    // key to exist in FEATURE_REGISTRY to include the row. There is currently
    // no real enum feature in the registry, so we reuse an existing key.
    const u = userEvent.setup();
    const features: FeatureRow[] = [
      {
        id: "f1",
        key: "rich_editor_math",
        valueType: "enum",
        enumOptions: ["basic", "advanced"],
        unit: null,
      },
    ];
    renderPanel({ features, cellValues: {} });
    const selects = screen.getAllByRole("combobox");
    await u.click(selects[0]);
    await u.click(await screen.findByRole("option", { name: "basic" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/plan-features",
        expect.objectContaining({ method: "PUT" }),
      );
    });
  });
});

/**
 * Đ-7 — ma trận gói × tính năng. Mỗi ô chỉ có placeholder "Default", nên nếu
 * không có nhãn thì MỌI ô đều đọc là "Default" — screen reader không biết đang ở
 * tính năng nào, gói nào. Tên ô phải nêu cả hai.
 */
describe("PlansManager — tên khả truy cập của ô ma trận (Đ-7)", () => {
  it("mỗi ô nêu CẢ tính năng và gói, nên không có hai ô cùng tên", async () => {
    renderPanel();
    const named = await screen.findAllByLabelText(/ — /);
    expect(named.length).toBeGreaterThan(0);
    const names = named.map((el) => el.getAttribute("aria-label"));
    expect(new Set(names).size).toBe(names.length);
  });

  it("renders inside ModernAppPage (single main[data-app-page=list], h1)", () => {
    const { container } = renderPanel();
    expect(container.querySelectorAll('main[data-app-page="list"]')).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/Plans|Gói/i);
  });
});
