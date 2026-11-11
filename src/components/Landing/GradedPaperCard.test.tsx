import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import GradedPaperCard from "./GradedPaperCard";
import { LANDING_COPY } from "./content";

describe("GradedPaperCard (D-444)", () => {
  it("renders student paper with mark and handwritten remark", () => {
    render(<GradedPaperCard copy={LANDING_COPY.vi} />);

    expect(screen.getByRole("figure", { name: "Bài làm đã chấm của Minh Hà" })).toBeInTheDocument();
    expect(screen.getByText("Bài tập 3: Hệ phương trình")).toBeInTheDocument();
    expect(screen.getByText("Nguyễn Minh Hà, lớp 9A2")).toBeInTheDocument();

    const mark = screen.getByText("8,5");
    expect(mark).toBeInTheDocument();

    expect(screen.getByText("x + 2y = 7 (1)")).toBeInTheDocument();
    expect(screen.getByText("3x − y = 7 (2)")).toBeInTheDocument();
    expect(screen.getByText("Từ (1): x = 7 − 2y")).toBeInTheDocument();
    expect(screen.getByText("Vậy y = 2, x = 3")).toBeInTheDocument();

    const remark = screen.getByText("Cách thế gọn. Lần sau thử lại nghiệm nhé.");
    expect(remark).toBeInTheDocument();
  });
});
