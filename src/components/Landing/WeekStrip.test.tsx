import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import WeekStrip from "./WeekStrip";

describe("WeekStrip (D-444)", () => {
  const milestones = [
    { when: "Thứ Hai", title: "Soạn bài", body: "Chữ, ảnh, video, bảng và công thức toán." },
    { when: "Thứ Ba", title: "Ra đề", body: "Viết câu hỏi một lần, dùng lại giữa các khoá." },
  ];

  it("renders title and milestones with when, title, and body", () => {
    render(<WeekStrip title="Một tuần dạy học, trong một cuốn sổ." milestones={milestones} />);

    expect(
      screen.getByRole("heading", { level: 2, name: "Một tuần dạy học, trong một cuốn sổ." }),
    ).toBeInTheDocument();
    expect(screen.getByText("Thứ Hai")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Soạn bài" })).toBeInTheDocument();
    expect(screen.getByText("Chữ, ảnh, video, bảng và công thức toán.")).toBeInTheDocument();

    expect(screen.getByText("Thứ Ba")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Ra đề" })).toBeInTheDocument();
    expect(screen.getByText("Viết câu hỏi một lần, dùng lại giữa các khoá.")).toBeInTheDocument();
  });
});
