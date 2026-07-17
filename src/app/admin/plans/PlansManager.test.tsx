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
    monthlyAmount: null,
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
    await u.click(screen.getAllByLabelText("Edit")[0]);
    expect(await screen.findByLabelText(/^name$/i)).toHaveValue("Free");
    await u.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/plans/p1",
        expect.objectContaining({ method: "PATCH" }),
      );
    });
  }, 15000);

  it("deletes a plan after confirming", async () => {
    const u = userEvent.setup();
    renderPanel();
    const deleteButtons = screen.getAllByLabelText("Delete");
    await u.click(deleteButtons[0]);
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

  it("rolls back a boolean toggle on save failure", async () => {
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
