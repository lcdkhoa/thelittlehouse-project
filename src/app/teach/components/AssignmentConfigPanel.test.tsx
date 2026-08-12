import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import AssignmentConfigPanel from "./AssignmentConfigPanel";

const flags = vi.hoisted(() => ({ canRubric: true }));
const openUpgrade = vi.fn();
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade }),
}));
// D-219: cổng rubric giải trên tier CHỦ KHOÁ (server dùng
// requireFeatureForTier(ctx.ownerTier, …)), nên component đọc useOwnerFeature —
// mock đúng tầng đó. Ca hai tier LỆCH nhau nằm ở
// AssignmentConfigPanel.owner-gate.test.tsx với provider THẬT: một mock như dưới
// đây làm hai tầng thành một nên không thể bắt được bug ấy.
vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: () => flags.canRubric,
}));

function renderPanel(props: Partial<Parameters<typeof AssignmentConfigPanel>[0]> = {}) {
  return renderWithProviders(
    <SnackbarProvider>
      <AssignmentConfigPanel lessonId="l1" {...props} />
    </SnackbarProvider>,
  );
}

const noAssignmentYet = { success: true, data: null };

beforeEach(() => {
  flags.canRubric = true;
  openUpgrade.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => noAssignmentYet })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("AssignmentConfigPanel", () => {
  it("loads defaults and renders the config form", async () => {
    renderPanel();
    expect(await screen.findByText("Assignment settings")).toBeInTheDocument();
    // The exact field label — the rubric section's hint text also contains
    // the substring "max points", so a /max points/i regex is ambiguous.
    expect(screen.getByText("Max points")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save settings" })).toBeDisabled();
  });

  it("saves changes via PUT /api/lessons/[id]/assignment", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body));
        return { ok: true, json: async () => ({ success: true, data: { ...body } }) };
      }
      return { ok: true, json: async () => noAssignmentYet };
    });
    vi.stubGlobal("fetch", fetchMock);
    const u = userEvent.setup();
    renderPanel();
    await screen.findByText("Assignment settings");

    const maxPointsInput = screen.getByDisplayValue("100");
    await u.clear(maxPointsInput);
    await u.type(maxPointsInput, "50");

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
    );
    await u.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/lessons/l1/assignment",
        expect.objectContaining({ method: "PUT" }),
      );
    });
    expect(await screen.findByText("Assignment settings saved")).toBeInTheDocument();
  });

  it("shows file-size/count fields only when FILE submission type is enabled", async () => {
    const u = userEvent.setup();
    renderPanel();
    await screen.findByText("Assignment settings");
    expect(screen.queryByText(/max file size/i)).not.toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: /file attachments/i }));
    expect(await screen.findByText(/max file size/i)).toBeInTheDocument();
  });

  it("blocks save and shows an error when no submission type is selected", async () => {
    const u = userEvent.setup();
    renderPanel();
    await screen.findByText("Assignment settings");
    // Deselect the default TEXT type.
    await u.click(screen.getByRole("button", { name: /written text/i }));

    const maxPointsInput = screen.getByDisplayValue("100");
    await u.clear(maxPointsInput);
    await u.type(maxPointsInput, "10");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
    );
    await u.click(screen.getByRole("button", { name: "Save settings" }));

    expect(await screen.findByText("Pick at least one submission type.")).toBeInTheDocument();
  });

  it("shows a locked rubric CTA and calls openUpgrade when not entitled", async () => {
    flags.canRubric = false;
    const u = userEvent.setup();
    renderPanel();
    await screen.findByText("Assignment settings");
    const lockBtn = screen.getByRole("button", { name: /upgrade to grade with a rubric/i });
    await u.click(lockBtn);
    expect(openUpgrade).toHaveBeenCalledWith("grading_rubric");
  });

  it("adds a rubric, edits a criterion, and validates the points sum before saving", async () => {
    const u = userEvent.setup();
    renderPanel();
    await screen.findByText("Assignment settings");

    // MUI's Switch sets role="switch" on its input, not "checkbox".
    await u.click(screen.getByRole("switch", { name: /use a rubric/i }));
    expect(screen.getByPlaceholderText("Criterion title")).toBeInTheDocument();

    // Sum (100 from default criterion) matches maxPoints (100) so save proceeds
    // and hits the PUT endpoint rather than showing the sum-mismatch error.
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        return {
          ok: true,
          json: async () => ({ success: true, data: JSON.parse(String(init.body)) }),
        };
      }
      return { ok: true, json: async () => noAssignmentYet };
    });
    vi.stubGlobal("fetch", fetchMock);

    await u.type(screen.getByPlaceholderText("Criterion title"), "Clarity");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
    );
    await u.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/lessons/l1/assignment",
        expect.objectContaining({ method: "PUT" }),
      );
    });
  });

  it("blocks save with a sum error when rubric criteria don't total the max points", async () => {
    renderPanel();
    await screen.findByText("Assignment settings");
    fireEvent.click(screen.getByRole("switch", { name: /use a rubric/i }));
    fireEvent.click(screen.getByRole("button", { name: "Add criterion" }));
    // The seeded criterion is 100 (= maxPoints); the added one starts at 0. Bump
    // it so the total (150) no longer matches the max points (100).
    const pointFields = screen.getAllByPlaceholderText("Points");
    fireEvent.change(pointFields[pointFields.length - 1], { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    // The alert carries the concrete max (100); the static hint text does not.
    expect(await screen.findByText(/must sum to the max points \(100\)/i)).toBeInTheDocument();
  });

  it("removes a rubric criterion", async () => {
    renderPanel();
    await screen.findByText("Assignment settings");
    fireEvent.click(screen.getByRole("switch", { name: /use a rubric/i }));
    fireEvent.click(screen.getByRole("button", { name: "Add criterion" }));
    expect(screen.getAllByPlaceholderText("Criterion title")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove criterion / })[1]);
    expect(screen.getAllByPlaceholderText("Criterion title")).toHaveLength(1);
  });

  it("toggles the allow-late switch (marks the form dirty)", async () => {
    renderPanel();
    await screen.findByText("Assignment settings");
    const save = screen.getByRole("button", { name: "Save settings" });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByRole("switch", { name: /allow late submissions/i }));
    await waitFor(() => expect(save).toBeEnabled());
  });
});
