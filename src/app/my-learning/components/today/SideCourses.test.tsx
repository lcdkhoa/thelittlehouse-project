import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../../test/render";
import SideCourses from "./SideCourses";

describe("SideCourses", () => {
  it("hiển thị câu rỗng khi không có khoá nào", () => {
    renderWithProviders(<SideCourses courses={[]} />, { locale: "vi" });

    expect(screen.getByText("Chưa có khoá học đang học.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Khoá đã hoàn thành/i })).toHaveAttribute(
      "href",
      "/my-learning/completed",
    );
  });

  it("hiển thị danh sách khoá học, lớp và tiến độ", () => {
    const courses = [
      { id: "c1", slug: "toan-9", title: "Toán 9", className: "Lớp 9A2", percent: 62 },
      { id: "c2", slug: "sinh-hoc", title: "Sinh học 9", className: null, percent: 15 },
    ];

    renderWithProviders(<SideCourses courses={courses} />, { locale: "vi" });

    expect(screen.getByText("Toán 9")).toBeInTheDocument();
    expect(screen.getByText("Lớp 9A2")).toBeInTheDocument();
    expect(screen.getByText("62%")).toBeInTheDocument();

    expect(screen.getByText("Sinh học 9")).toBeInTheDocument();
    expect(screen.getByText("Tự học")).toBeInTheDocument();
    expect(screen.getByText("15%")).toBeInTheDocument();

    const linkToCourse = screen.getByRole("link", { name: /Toán 9/i });
    expect(linkToCourse).toHaveAttribute("href", "/courses/toan-9");
  });
});
