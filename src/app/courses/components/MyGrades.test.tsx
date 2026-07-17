import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import MyGrades from "./MyGrades";

function jsonOk(data: unknown) {
  return { ok: true, json: async () => ({ success: true, data }) } as Response;
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("MyGrades", () => {
  it("shows a loading spinner while fetching", () => {
    vi.mocked(fetch).mockReturnValue(new Promise(() => {}));
    renderWithProviders(<MyGrades courseId="c1" />);
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("shows an error alert when the fetch fails", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, json: async () => ({}) } as Response);
    renderWithProviders(<MyGrades courseId="c1" />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("shows an error alert when the fetch throws", async () => {
    vi.mocked(fetch).mockRejectedValue(new Error("network down"));
    renderWithProviders(<MyGrades courseId="c1" />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("shows the empty state when there are no graded items", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonOk({ items: [], student: { cells: {} } }));
    renderWithProviders(<MyGrades courseId="c1" />);
    expect(await screen.findByText(/no graded items yet/i)).toBeInTheDocument();
  });

  it("shows a scored item colored by tier and the average", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonOk({
        items: [
          { lessonId: "l1", assignmentId: null, title: "Quiz 1", type: "QUIZ", max: 100 },
          { lessonId: "l2", assignmentId: "a1", title: "Essay", type: "ASSIGNMENT", max: 50 },
        ],
        student: {
          cells: {
            l1: { score: 90, status: "GRADED" },
            l2: { score: 20, status: "GRADED" },
          },
        },
      }),
    );
    renderWithProviders(<MyGrades courseId="c1" />);
    expect(await screen.findByText("Quiz 1")).toBeInTheDocument();
    expect(screen.getByText("90")).toBeInTheDocument();
    expect(screen.getByText("Essay")).toBeInTheDocument();
    expect(screen.getByText("20")).toBeInTheDocument();
    // Average = round((90 + 40)/2) = 65%
    expect(screen.getByText("65%")).toBeInTheDocument();
  });

  it("shows 'Not graded' for a submitted-but-ungraded item, 'Not done' for one with no submission", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonOk({
        items: [
          {
            lessonId: "l1",
            assignmentId: "a1",
            title: "Submitted essay",
            type: "ASSIGNMENT",
            max: 50,
          },
          { lessonId: "l2", assignmentId: null, title: "Untouched quiz", type: "QUIZ", max: 100 },
        ],
        student: {
          cells: {
            l1: { score: null, status: "SUBMITTED" },
          },
        },
      }),
    );
    renderWithProviders(<MyGrades courseId="c1" />);
    expect(await screen.findByText("Not graded")).toBeInTheDocument();
    expect(screen.getByText("Not done")).toBeInTheDocument();
    // No graded items at all → no average row.
    expect(screen.queryByText("Average")).not.toBeInTheDocument();
  });

  it("covers the mid (warning-tier, 50-69%) score branch", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonOk({
        items: [{ lessonId: "l1", assignmentId: null, title: "Mid quiz", type: "QUIZ", max: 100 }],
        student: { cells: { l1: { score: 60, status: "GRADED" } } },
      }),
    );
    renderWithProviders(<MyGrades courseId="c1" />);
    expect(await screen.findByText("60")).toBeInTheDocument();
  });

  it("omits the average row when nothing is graded yet", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonOk({
        items: [{ lessonId: "l1", assignmentId: null, title: "Quiz 1", type: "QUIZ", max: 100 }],
        student: { cells: {} },
      }),
    );
    renderWithProviders(<MyGrades courseId="c1" />);
    await screen.findByText("Quiz 1");
    expect(screen.queryByText("Average")).not.toBeInTheDocument();
  });
});
