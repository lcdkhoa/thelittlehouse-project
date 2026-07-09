import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import GradebookView from "./GradebookView";

// Feature gates — mutable flags for per-test toggle.
const flags = vi.hoisted(() => ({ gradebookExport: true }));
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: (key: string) => ({
    allowed: key === "gradebook_export" ? flags.gradebookExport : true,
    requiredPlan: null,
  }),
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
  it("renders Export CSV as a secondary ModernButton when allowed", () => {
    flags.gradebookExport = true;
    renderGradebook();
    const exportBtn = screen.getByRole("link", { name: /export csv/i });
    expect(exportBtn).toHaveAttribute("data-variant", "secondary");
  });

  it("renders a locked secondary button when gradebook_export is denied", () => {
    flags.gradebookExport = false;
    renderGradebook();
    const lockedBtn = screen.getByRole("button", { name: /export csv/i });
    expect(lockedBtn).toHaveAttribute("data-variant", "secondary");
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
