import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import LaneDoors from "./LaneDoors";

describe("LaneDoors (D-444)", () => {
  it("marks the teacher door with aria-current='page' when currentLane is teacher", () => {
    render(
      <LaneDoors
        currentLane="teacher"
        teacherLabel="Tôi là giáo viên"
        studentLabel="Tôi là học sinh"
        groupLabel="Chọn phía của bạn"
      />,
    );

    const teacherLink = screen.getByRole("link", { name: "Tôi là giáo viên" });
    const studentLink = screen.getByRole("link", { name: "Tôi là học sinh" });

    expect(teacherLink).toHaveAttribute("aria-current", "page");
    expect(teacherLink).toHaveAttribute("href", "/teaching");
    expect(studentLink).not.toHaveAttribute("aria-current");
    expect(studentLink).toHaveAttribute("href", "/learning");
  });

  it("marks the student door with aria-current='page' when currentLane is student", () => {
    render(
      <LaneDoors
        currentLane="student"
        teacherLabel="I teach"
        studentLabel="I study"
        groupLabel="Choose your side"
      />,
    );

    const teacherLink = screen.getByRole("link", { name: "I teach" });
    const studentLink = screen.getByRole("link", { name: "I study" });

    expect(studentLink).toHaveAttribute("aria-current", "page");
    expect(studentLink).toHaveAttribute("href", "/learning");
    expect(teacherLink).not.toHaveAttribute("aria-current");
    expect(teacherLink).toHaveAttribute("href", "/teaching");
  });
});
