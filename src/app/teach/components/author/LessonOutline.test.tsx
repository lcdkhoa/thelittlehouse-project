import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../../test/render";
import LessonOutline from "./LessonOutline";
import type { OutlineChapter } from "./outline";

const chapters: OutlineChapter[] = [
  {
    id: "mod-1",
    title: "Foundations",
    number: 1,
    lessonCount: 2,
    locked: true,
    groups: [
      {
        id: null,
        title: null,
        locked: false,
        lessons: [
          {
            id: "les-1",
            title: "Welcome",
            type: "READING",
            number: 1,
            hasContent: true,
            locked: false,
          },
        ],
      },
      {
        id: "sec-1",
        title: "Deep Dive",
        locked: true,
        lessons: [
          {
            id: "les-2",
            title: "Quiz Time",
            type: "QUIZ",
            number: 2,
            hasContent: false,
            locked: true,
          },
        ],
      },
    ],
  },
  {
    id: "mod-2",
    title: "Practice",
    number: 2,
    lessonCount: 1,
    locked: false,
    groups: [
      {
        id: null,
        title: null,
        locked: false,
        lessons: [
          {
            id: "les-3",
            title: "Final Project",
            type: "ASSIGNMENT",
            number: 1,
            hasContent: true,
            locked: false,
          },
        ],
      },
    ],
  },
];

describe("LessonOutline", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renders header with back link, course title, and readiness", () => {
    const onNavigate = vi.fn();
    renderWithProviders(
      <LessonOutline
        courseId="course-1"
        courseTitle="TypeScript Mastery"
        chapters={chapters}
        currentLessonId="les-1"
        readiness={{ ready: 2, total: 3 }}
        onNavigate={onNavigate}
      />,
    );

    const backLink = screen.getByRole("link", { name: /Back to course/i });
    expect(backLink).toHaveAttribute("href", "/teach/courses/course-1");
    fireEvent.click(backLink);
    expect(onNavigate).toHaveBeenCalledWith("/teach/courses/course-1");

    expect(screen.getByText("TypeScript Mastery")).toBeInTheDocument();
    expect(screen.getByText("2/3 with content")).toBeInTheDocument();
  });

  it("hides readiness when null", () => {
    renderWithProviders(
      <LessonOutline
        courseId="course-1"
        courseTitle="TypeScript Mastery"
        chapters={chapters}
        currentLessonId="les-1"
        readiness={null}
        onNavigate={vi.fn()}
      />,
    );

    expect(screen.queryByText(/with content/i)).not.toBeInTheDocument();
  });

  it("renders chapters, groups, lessons, current state, no-content dot, and level-accurate locks", () => {
    const onNavigate = vi.fn();
    renderWithProviders(
      <LessonOutline
        courseId="course-1"
        courseTitle="TypeScript Mastery"
        chapters={chapters}
        currentLessonId="les-1"
        readiness={{ ready: 2, total: 3 }}
        onNavigate={onNavigate}
      />,
    );

    expect(screen.getByText("Chapter 1 · 2 lessons")).toBeInTheDocument();
    expect(screen.getByText("Foundations")).toBeInTheDocument();
    expect(screen.getByText("Deep Dive")).toBeInTheDocument();

    const currentLink = screen.getByRole("link", { name: /Welcome/i });
    expect(currentLink).toHaveAttribute("aria-current", "page");
    expect(currentLink).toHaveAttribute("href", "/teach/lessons/les-1");

    const quizLink = screen.getByRole("link", { name: /Quiz Time/i });
    expect(quizLink).not.toHaveAttribute("aria-current");
    fireEvent.click(quizLink);
    expect(onNavigate).toHaveBeenCalledWith("/teach/lessons/les-2");

    // 1 chapter lock (mod-1) + 1 group lock (sec-1) + 1 lesson lock (les-2) = 3
    expect(screen.getAllByLabelText("Access restricted")).toHaveLength(3);
    // Only les-2 has hasContent: false
    expect(screen.getAllByLabelText("No content yet")).toHaveLength(1);
  });

  it("routes add lesson and add chapter links through onNavigate", () => {
    const onNavigate = vi.fn();
    renderWithProviders(
      <LessonOutline
        courseId="course-1"
        courseTitle="TypeScript Mastery"
        chapters={chapters}
        currentLessonId="les-1"
        readiness={null}
        onNavigate={onNavigate}
      />,
    );

    const addLessonLinks = screen.getAllByRole("link", { name: /Add lesson/i });
    expect(addLessonLinks[0]).toHaveAttribute(
      "href",
      "/teach/courses/course-1?add=lesson&module=mod-1",
    );
    fireEvent.click(addLessonLinks[0]);
    expect(onNavigate).toHaveBeenCalledWith("/teach/courses/course-1?add=lesson&module=mod-1");

    const addChapterLink = screen.getByRole("link", { name: /Add chapter/i });
    expect(addChapterLink).toHaveAttribute("href", "/teach/courses/course-1?add=module");
    fireEvent.click(addChapterLink);
    expect(onNavigate).toHaveBeenCalledWith("/teach/courses/course-1?add=module");
  });

  it("toggles chapter collapse and persists to localStorage safely", () => {
    renderWithProviders(
      <LessonOutline
        courseId="course-1"
        courseTitle="TypeScript Mastery"
        chapters={chapters}
        currentLessonId="les-1"
        readiness={null}
        onNavigate={vi.fn()}
      />,
    );

    const toggleMod1 = screen.getByRole("button", { name: /Foundations/i });
    expect(toggleMod1).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggleMod1);
    expect(toggleMod1).toHaveAttribute("aria-expanded", "false");
    expect(localStorage.getItem("lh:outline-collapsed:course-1")).toContain("mod-1");
  });

  it("M2: initial render uses default collapsed state even when localStorage has saved state, then applies localStorage after mount", async () => {
    const { render, within } = await import("@testing-library/react");
    const { renderToString } = await import("react-dom/server");
    localStorage.setItem("lh:outline-collapsed:course-1", JSON.stringify(["mod-1"]));
    const html = renderToString(
      <LessonOutline
        courseId="course-1"
        courseTitle="Course 1"
        chapters={chapters}
        currentLessonId="other-les"
        readiness={null}
        onNavigate={vi.fn()}
      />,
    );
    const ssrRoot = document.createElement("div");
    ssrRoot.innerHTML = html;
    expect(within(ssrRoot).getByRole("button", { name: /Foundations/i })).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    render(
      <LessonOutline
        courseId="course-1"
        courseTitle="Course 1"
        chapters={chapters}
        currentLessonId="other-les"
        readiness={null}
        onNavigate={vi.fn()}
      />,
    );
    const toggleMod1 = screen.getByRole("button", { name: /Foundations/i });
    expect(toggleMod1).toHaveAttribute("aria-expanded", "false");
  });
});
