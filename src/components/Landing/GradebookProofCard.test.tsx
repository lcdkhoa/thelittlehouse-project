import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import GradebookProofCard from "./GradebookProofCard";
import { LANDING_COPY } from "./content";

describe("GradebookProofCard (D-444)", () => {
  it("renders the 5 students and their statuses", () => {
    render(<GradebookProofCard copy={LANDING_COPY.vi} seatCap={15} />);

    expect(screen.getByRole("figure", { name: "Sổ chấm của lớp 9A2" })).toBeInTheDocument();
    expect(screen.getByText("Toán 9, lớp 9A2")).toBeInTheDocument();
    expect(screen.getByText("Bài tập 3: Hệ phương trình")).toBeInTheDocument();

    expect(screen.getByText("Nguyễn Minh Hà")).toBeInTheDocument();
    expect(screen.getByText("8,5")).toBeInTheDocument();
    expect(screen.getByText("Lê Thu An")).toBeInTheDocument();
    expect(screen.getByText("9")).toBeInTheDocument();
    expect(screen.getByText("Trần Đức Long")).toBeInTheDocument();
    expect(screen.getByText("Đỗ Gia Huy")).toBeInTheDocument();
    expect(screen.getAllByText("Chờ chấm")).toHaveLength(2);
    expect(screen.getByText("Phạm Bảo Vy")).toBeInTheDocument();
    expect(screen.getByText("Chưa nộp")).toBeInTheDocument();
  });

  it("formats the seat line dynamically according to seatCap", () => {
    const { rerender } = render(<GradebookProofCard copy={LANDING_COPY.vi} seatCap={15} />);
    expect(screen.getByText("12/15 ghế đang dùng")).toBeInTheDocument();

    rerender(<GradebookProofCard copy={LANDING_COPY.vi} seatCap={20} />);
    expect(screen.getByText("12/20 ghế đang dùng")).toBeInTheDocument();
  });
});
