import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { renderWithProviders, screen, userEvent } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ClassScheduleView from "./ClassScheduleView";
import type { ScheduleRowDto } from "./schedule-types";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock("@/contexts/OwnerEntitlementContext", () => ({ useOwnerFeature: () => true }));

const rows: ScheduleRowDto[] = [
  {
    scope: "module",
    id: "m1",
    title: "Chapter 1",
    depth: 0,
    isAssignment: false,
    course: {
      availableFrom: "2026-09-01T00:00:00.000Z",
      availableUntil: null,
      dueAt: null,
      hasPassword: true,
    },
    override: null,
  },
  {
    scope: "lesson",
    id: "l1",
    title: "Homework",
    depth: 1,
    isAssignment: true,
    course: {
      availableFrom: null,
      availableUntil: null,
      dueAt: "2026-09-10T00:00:00.000Z",
      hasPassword: false,
    },
    override: {
      windowSet: false,
      availableFrom: null,
      availableUntil: null,
      dueSet: true,
      dueAt: null,
      passwordSet: false,
      hasPassword: false,
    },
  },
];

function renderView(status: "ACTIVE" | "ENDED" = "ACTIVE") {
  renderWithProviders(
    <SnackbarProvider>
      <ClassScheduleView classId="clsA" status={status} rows={rows} />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { updated: 3 } }),
    }),
  );
});

describe("ClassScheduleView", () => {
  it("shows course values and what this class does", () => {
    renderView();
    expect(screen.getByText("Chapter 1")).toBeInTheDocument();
    expect(screen.getAllByText("Follows the course").length).toBeGreaterThan(0);
    expect(screen.getByText(/No due date/)).toBeInTheDocument();
  });

  it("ENDED class: read-only notice, no Edit, no Shift", () => {
    renderView("ENDED");
    expect(screen.getByText(/read-only/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Edit$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Shift whole schedule/ })).not.toBeInTheDocument();
  });

  it("Edit opens the item dialog", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getAllByRole("button", { name: /^Edit$/ })[0]!);
    expect(await screen.findByText("Class schedule — Chapter 1")).toBeInTheDocument();
  });

  it("Shift posts the number of days and reports how many items moved", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: /Shift whole schedule/ }));
    await user.type(screen.getByLabelText(/Days \(negative = earlier\)/), "30");
    await user.click(screen.getByRole("button", { name: /^Shift schedule$/ }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/classes/clsA/schedule/shift",
        expect.objectContaining({ method: "POST", body: JSON.stringify({ days: 30 }) }),
      ),
    );
    expect(await screen.findByText("Shifted 3 items")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });
});
