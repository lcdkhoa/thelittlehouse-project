import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";
import AssignmentFacts, { assignmentStatusKind } from "./AssignmentFacts";

describe("assignmentStatusKind", () => {
  it.each([
    [null, false, false, "notSubmitted"],
    [null, true, false, "overdue"],
    [null, true, true, "closed"],
    ["SUBMITTED", true, true, "submitted"],
    ["GRADED", false, false, "graded"],
    ["RETURNED", false, false, "returned"],
  ] as const)("%s / overdue=%s / closed=%s ⇒ %s", (s, overdue, closed, want) => {
    expect(assignmentStatusKind({ submissionStatus: s, overdue, closed })).toBe(want);
  });
});

describe("AssignmentFacts", () => {
  it("BUG #5: tổng điểm ghi 'điểm', không ghi tên loại bài", () => {
    renderWithProviders(
      <AssignmentFacts maxPoints={100} due={null} questionCount={2} status="notSubmitted" />,
      { locale: "vi" },
    );
    expect(screen.getByText("100 điểm")).toBeInTheDocument();
    expect(screen.queryByText(/bài tập/i)).toBeNull();
    expect(screen.getByText("Không có hạn")).toBeInTheDocument();
    expect(screen.getByText("2 câu")).toBeInTheDocument();
    expect(screen.getByText("Chưa nộp")).toBeInTheDocument();
  });

  it("không có câu hỏi ⇒ không có ô Số câu; có hạn ⇒ hiện giờ:phút ngày", () => {
    renderWithProviders(
      <AssignmentFacts
        maxPoints={10}
        due={new Date(2026, 9, 18, 20, 0)}
        questionCount={0}
        status="graded"
      />,
      { locale: "en" },
    );
    expect(screen.queryByText("Questions")).toBeNull();
    expect(screen.getByText("20:00 18/10/2026")).toBeInTheDocument();
    expect(screen.getByText("Graded")).toBeInTheDocument();
  });
});
