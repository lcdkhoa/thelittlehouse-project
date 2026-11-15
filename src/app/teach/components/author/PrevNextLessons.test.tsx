import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../../test/render";
import PrevNextLessons from "./PrevNextLessons";
import type { OutlineLesson } from "./outline";

const prevLesson: OutlineLesson = {
  id: "les-1",
  title: "Introduction",
  type: "READING",
  number: 1,
  hasContent: true,
  locked: false,
};

const nextLesson: OutlineLesson = {
  id: "les-3",
  title: "Final Quiz",
  type: "QUIZ",
  number: 3,
  hasContent: true,
  locked: false,
};

describe("PrevNextLessons", () => {
  it("renders both prev and next lesson cards and calls onNavigate", () => {
    const onNavigate = vi.fn();
    renderWithProviders(
      <PrevNextLessons
        courseId="c-1"
        prev={prevLesson}
        next={nextLesson}
        onNavigate={onNavigate}
      />,
    );

    const prevLink = screen.getByRole("link", { name: /Previous lesson.*Introduction/i });
    expect(prevLink).toHaveAttribute("href", "/teach/lessons/les-1");
    fireEvent.click(prevLink);
    expect(onNavigate).toHaveBeenCalledWith("/teach/lessons/les-1");

    const nextLink = screen.getByRole("link", { name: /Next lesson.*Final Quiz/i });
    expect(nextLink).toHaveAttribute("href", "/teach/lessons/les-3");
    fireEvent.click(nextLink);
    expect(onNavigate).toHaveBeenCalledWith("/teach/lessons/les-3");
  });

  it("falls back to Back to course when prev is null", () => {
    const onNavigate = vi.fn();
    renderWithProviders(
      <PrevNextLessons courseId="c-1" prev={null} next={nextLesson} onNavigate={onNavigate} />,
    );

    const backLink = screen.getByRole("link", { name: /Back to course/i });
    expect(backLink).toHaveAttribute("href", "/teach/courses/c-1");
    fireEvent.click(backLink);
    expect(onNavigate).toHaveBeenCalledWith("/teach/courses/c-1");
  });

  it("falls back to Back to course when next is null", () => {
    const onNavigate = vi.fn();
    renderWithProviders(
      <PrevNextLessons courseId="c-1" prev={prevLesson} next={null} onNavigate={onNavigate} />,
    );

    const backLink = screen.getByRole("link", { name: /Back to course/i });
    expect(backLink).toHaveAttribute("href", "/teach/courses/c-1");
    fireEvent.click(backLink);
    expect(onNavigate).toHaveBeenCalledWith("/teach/courses/c-1");
  });
});
