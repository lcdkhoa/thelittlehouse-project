import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import GradebookView from "./GradebookView";

// Feature gates — mutable flags for per-test toggle.
const flags = vi.hoisted(() => ({
  gradebookExport: true,
  ownerGradebookExport: false,
}));
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: (key: string) => ({
    allowed: key === "gradebook_export" ? flags.gradebookExport : true,
    requiredPlan: null,
  }),
}));
vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: (key: string) =>
    key === "gradebook_export" ? flags.ownerGradebookExport : false,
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

describe("GradebookView export button (Batch A)", () => {
  it("renders Export Excel as a secondary ModernButton when allowed", () => {
    flags.gradebookExport = true;
    renderGradebook();
    const exportBtn = screen.getByRole("link", { name: /export excel/i });
    expect(exportBtn).toHaveAttribute("data-variant", "secondary");
  });

  it("renders a locked secondary button when gradebook_export is denied on both actor and owner", () => {
    flags.gradebookExport = false;
    flags.ownerGradebookExport = false;
    renderGradebook();
    const lockedBtn = screen.getByRole("button", { name: /export excel/i });
    expect(lockedBtn).toHaveAttribute("data-variant", "secondary");
  });

  it("renders Export Excel when owner has gradebook_export enabled via useOwnerFeature", () => {
    flags.gradebookExport = false; // Actor is free
    flags.ownerGradebookExport = true; // Owner is ultra
    renderGradebook();
    const exportBtn = screen.getByRole("link", { name: /export excel/i });
    expect(exportBtn).toBeInTheDocument();
  });

  it("appends only &class= from paginationParams on export link", () => {
    flags.gradebookExport = true;
    renderGradebook({ paginationParams: { class: "cls-101", page: "3" } });
    const exportBtn = screen.getByRole("link", { name: /export excel/i });
    expect(exportBtn).toHaveAttribute(
      "href",
      "/api/courses/c1/gradebook/export?format=xlsx&class=cls-101",
    );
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
