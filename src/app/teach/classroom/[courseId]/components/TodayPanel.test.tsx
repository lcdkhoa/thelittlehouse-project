import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../../../test/render";
import TodayPanel, { ClassMetricsPanel } from "./TodayPanel";

describe("TodayPanel", () => {
  it("shows a row with a link for each kind of work that exists", () => {
    renderWithProviders(
      <TodayPanel
        toGrade={3}
        behind={4}
        gradeHref="/g?filter=need-grading"
        behindHref="/s?filter=behind"
      />,
      { locale: "en" },
    );
    expect(screen.getByText("3 submissions are waiting to be graded")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Grade now" })).toHaveAttribute(
      "href",
      "/g?filter=need-grading",
    );
    expect(screen.getByText("4 learners are falling behind")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See learners" })).toHaveAttribute(
      "href",
      "/s?filter=behind",
    );
  });

  it("hides a row whose count is zero", () => {
    renderWithProviders(<TodayPanel toGrade={0} behind={2} gradeHref="/g" behindHref="/s" />, {
      locale: "en",
    });
    expect(screen.queryByText(/waiting to be graded/)).not.toBeInTheDocument();
    expect(screen.getByText("2 learners are falling behind")).toBeInTheDocument();
  });

  it("says so when there is nothing to do", () => {
    renderWithProviders(<TodayPanel toGrade={0} behind={0} gradeHref="/g" behindHref="/s" />, {
      locale: "en",
    });
    expect(screen.getByText("Nothing is pending in this class.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("ClassMetricsPanel", () => {
  it("shows an em dash when no score exists yet", () => {
    renderWithProviders(<ClassMetricsPanel avgProgress={64} avgScore={null} />, { locale: "en" });
    expect(screen.getByText("64%")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
  });
  it("shows the average score as a percent", () => {
    renderWithProviders(<ClassMetricsPanel avgProgress={10} avgScore={78} />, { locale: "en" });
    expect(screen.getByText("78%")).toBeInTheDocument();
  });
});
