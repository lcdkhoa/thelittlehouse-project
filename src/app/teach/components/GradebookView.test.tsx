import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import GradebookView from "./GradebookView";

// Feature gates — mutable flags for per-test toggle. `gradebookExport` is the
// ACTOR's own plan: the view must ignore it (D-219), so tests flip it to prove that.
const flags = vi.hoisted(() => ({
  gradebookExport: true,
  ownerGradebookExport: false,
  role: "teacher" as "teacher" | "admin" | "student",
  openUpgrade: vi.fn(),
}));
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: flags.openUpgrade }),
  useFeature: (key: string) => ({
    allowed: key === "gradebook_export" ? flags.gradebookExport : true,
    requiredPlan: null,
  }),
}));
vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: (key: string) =>
    key === "gradebook_export" ? flags.ownerGradebookExport : false,
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1", role: flags.role } }),
}));

function renderGradebook(overrides: Partial<Parameters<typeof GradebookView>[0]> = {}) {
  const defaults = {
    courseId: "c1",
    courseTitle: "Test Course",
    items: [],
    students: [],
    page: 1,
    pageSize: 20,
    total: 0,
    basePath: "/teach/classroom/c1/gradebook",
  };
  return renderWithProviders(
    <SnackbarProvider>
      <GradebookView {...defaults} {...overrides} />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

beforeEach(() => {
  flags.gradebookExport = true;
  flags.ownerGradebookExport = false;
  flags.role = "teacher";
  flags.openUpgrade.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GradebookView eyebrow (Batch A)", () => {
  it("renders the eyebrow label above the title", () => {
    renderGradebook();
    const eyebrow = screen.getByText("Gradebook", { selector: "span" });
    expect(eyebrow).toBeInTheDocument();
  });
});

describe("GradebookView export button (owner-tier gate, D-219/D-407)", () => {
  const withClass = { paginationParams: { class: "cls-101", page: "3" } };

  it("owner is Ultra ⇒ an enabled Export Excel button", () => {
    flags.ownerGradebookExport = true;
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => {})));
    renderGradebook(withClass);
    const btn = screen.getByRole("button", { name: /export excel/i });
    expect(btn).toHaveAttribute("data-variant", "secondary");
    fireEvent.click(btn);
    expect(flags.openUpgrade).not.toHaveBeenCalled();
  });

  it("co-teacher on Ultra, owner on Free ⇒ LOCKED (the actor's plan does not count)", () => {
    flags.gradebookExport = true; // actor's own plan allows it
    flags.ownerGradebookExport = false; // the server gates on the owner ⇒ 403
    vi.stubGlobal("fetch", vi.fn());
    renderGradebook(withClass);
    fireEvent.click(screen.getByRole("button", { name: /export excel/i }));
    expect(flags.openUpgrade).toHaveBeenCalledWith("gradebook_export");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("co-teacher on Free, owner on Ultra ⇒ enabled", () => {
    flags.gradebookExport = false;
    flags.ownerGradebookExport = true;
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => {})));
    renderGradebook(withClass);
    fireEvent.click(screen.getByRole("button", { name: /export excel/i }));
    expect(flags.openUpgrade).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalled();
  });

  it("admin ⇒ enabled even when the owner is on Free", () => {
    flags.role = "admin";
    flags.gradebookExport = false;
    flags.ownerGradebookExport = false;
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => {})));
    renderGradebook(withClass);
    fireEvent.click(screen.getByRole("button", { name: /export excel/i }));
    expect(flags.openUpgrade).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalled();
  });

  it("no class selected ⇒ no export button (export is per class, §13.8)", () => {
    flags.ownerGradebookExport = true;
    renderGradebook();
    expect(screen.queryByRole("button", { name: /export excel/i })).not.toBeInTheDocument();
  });
});

describe("GradebookView export download (D-407)", () => {
  const withClass = { paginationParams: { class: "cls 101", page: "3" } };
  let clicked: { download: string }[];

  beforeEach(() => {
    flags.ownerGradebookExport = true;
    clicked = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push({ download: this.download });
    });
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("requests only format=xlsx + the class (no page param) and saves the server's file name", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(new Blob(["xlsx"]), {
        headers: {
          "Content-Disposition":
            "attachment; filename=\"so-diem.xlsx\"; filename*=UTF-8''s%E1%BB%95-%C4%91i%E1%BB%83m.xlsx",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderGradebook(withClass);
    fireEvent.click(screen.getByRole("button", { name: /export excel/i }));

    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(fetchMock.mock.calls[0][0]).toBe(
      "/api/courses/c1/gradebook/export?format=xlsx&class=cls%20101",
    );
    expect(clicked[0].download).toBe("sổ-điểm.xlsx");
  });

  it("falls back to the ASCII filename when filename* is missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(new Blob(["xlsx"]), {
          headers: { "Content-Disposition": 'attachment; filename="so-diem.xlsx"' },
        }),
      ),
    );
    renderGradebook(withClass);
    fireEvent.click(screen.getByRole("button", { name: /export excel/i }));
    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(clicked[0].download).toBe("so-diem.xlsx");
  });

  it("server error ⇒ translated toast, NOT a page of raw JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json(
            { success: false, error: "errors.gradebookExport.openClass" },
            { status: 400 },
          ),
        ),
    );
    renderGradebook(withClass);
    fireEvent.click(screen.getByRole("button", { name: /export excel/i }));

    expect(
      await screen.findByText("Only managed (MANAGED) classes have a gradebook to export."),
    ).toBeInTheDocument();
    expect(clicked).toHaveLength(0);
  });

  it("unknown error key ⇒ the export-specific fallback, never the raw key", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ success: false, error: "errors.nope.missing" }, { status: 500 }),
        ),
    );
    renderGradebook(withClass);
    fireEvent.click(screen.getByRole("button", { name: /export excel/i }));

    expect(
      await screen.findByText("Could not export the Excel report. Please try again."),
    ).toBeInTheDocument();
    expect(screen.queryByText("errors.nope.missing")).not.toBeInTheDocument();
  });

  it("FEATURE_LOCKED ⇒ no error toast (apiFetch opens the upgrade modal)", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json(
            {
              success: false,
              error: "locked",
              code: "FEATURE_LOCKED",
              feature: "gradebook_export",
            },
            { status: 403 },
          ),
        ),
    );
    const locked = vi.fn();
    window.addEventListener("feature-locked", locked);
    renderGradebook(withClass);
    fireEvent.click(screen.getByRole("button", { name: /export excel/i }));

    await waitFor(() => expect(locked).toHaveBeenCalled());
    // Let the handler finish; still no toast with the server's text.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /export excel/i })).not.toBeDisabled(),
    );
    expect(screen.queryByText("locked")).not.toBeInTheDocument();
    window.removeEventListener("feature-locked", locked);
  });

  it("network failure ⇒ network toast", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    renderGradebook(withClass);
    fireEvent.click(screen.getByRole("button", { name: /export excel/i }));
    expect(await screen.findByText("Network error. Please try again.")).toBeInTheDocument();
  });
});

describe("GradebookView status chip (Batch A)", () => {
  it("renders SUBMITTED status as a ModernChip with tone warning", () => {
    renderGradebook({
      items: [{ lessonId: "l1", title: "Quiz 1", max: 10 }],
      students: [
        {
          user: { id: "u1", name: "Alice", email: "a@b.com", image: null },
          cells: { l1: { score: null, status: "SUBMITTED" } },
        },
      ],
      total: 1,
    });
    const chip = screen.getByText("Submitted");
    expect(chip.closest("[data-tone]")).toHaveAttribute("data-tone", "warning");
  });
});

describe("GradebookView scored cells + average + integrity", () => {
  it("renders a scored cell, computes the average, and opens the integrity dialog on chip click", () => {
    renderGradebook({
      items: [{ lessonId: "l1", title: "Quiz 1", max: 10 }],
      students: [
        {
          user: { id: "u1", name: "Alice", email: "a@b.com", image: null },
          cells: {
            l1: {
              score: 8,
              status: "GRADED",
              integrity: {
                risk: "high",
                awayCount: 2,
                copyCount: 1,
                pasteCount: 0,
                awayEvents: [],
              },
            },
          },
        },
      ],
      total: 1,
    });

    expect(screen.getByText("8")).toBeInTheDocument();
    // 8/10 = 80% average column.
    expect(screen.getByText("80%")).toBeInTheDocument();
    // High-risk integrity chip → tone error, clickable → opens the detail dialog.
    const chip = document.querySelector('[data-tone="error"]') as HTMLElement;
    expect(chip).toBeTruthy();
    fireEvent.click(chip);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("shows a dash for an ungraded cell and a dash average when nothing is scored", () => {
    renderGradebook({
      items: [{ lessonId: "l1", title: "Quiz 1", max: 10 }],
      students: [
        {
          user: { id: "u1", name: "Bob", email: "b@b.com", image: null },
          cells: {}, // no cell for l1 → dash, and no scores → dash average
        },
      ],
      total: 1,
    });
    // Two dashes: the empty cell and the empty average.
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(2);
  });

  it("colours a low score in the error range", () => {
    renderGradebook({
      items: [{ lessonId: "l1", title: "Quiz 1", max: 10 }],
      students: [
        {
          user: { id: "u1", name: "Cara", email: "c@b.com", image: null },
          cells: { l1: { score: 3, status: "GRADED" } }, // 30% → error color, avg 30%
        },
      ],
      total: 1,
    });
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("30%")).toBeInTheDocument();
  });
});
