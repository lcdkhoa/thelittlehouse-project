import { describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import ResumeHero from "./ResumeHero";
import type { SerializedEnrollment } from "../data";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({
    t: (k: string, vars?: Record<string, unknown>) => (vars ? `${k}:${JSON.stringify(vars)}` : k),
    locale: "en",
  }),
}));

const enrollment = (over: Record<string, unknown> = {}): SerializedEnrollment =>
  ({
    lastLessonId: "l1",
    course: {
      slug: "toan-10",
      title: "Toán 10",
      modules: [{ id: "m1", lessons: [{ id: "l1" }, { id: "l2" }] }],
    },
    ...over,
  }) as unknown as SerializedEnrollment;

const renderT = (e: SerializedEnrollment | null, completed: string[] = []) =>
  render(
    <ThemeProvider theme={appTheme}>
      <ResumeHero enrollment={e} completedLessonIds={completed} />
    </ThemeProvider>,
  );

describe("ResumeHero", () => {
  it("renders library suggestion card when there is no enrollment to resume", () => {
    renderT(null);
    expect(screen.getByText("myLearning.today.resumeCourseEmpty")).toBeInTheDocument();
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/courses");
  });

  it("renders the course title and a resume link with the last lesson", () => {
    renderT(enrollment(), ["l1"]);
    expect(screen.getAllByText("Toán 10")[0]).toBeInTheDocument();
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/courses/toan-10/learn?lesson=l1");
  });

  it("omits the lesson query when there is no last lesson", () => {
    renderT(enrollment({ lastLessonId: null }));
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/courses/toan-10/learn");
  });

  it("renders cover image as a background div without next/image (C1)", () => {
    const { container } = renderT(
      enrollment({
        course: {
          slug: "toan-10",
          title: "Toán 10",
          coverImage: "https://res.cloudinary.com/demo/image/upload/sample.jpg",
          modules: [{ id: "m1", lessons: [{ id: "l1" }] }],
        },
      }),
    );
    // next/image produces an <img> tag; CourseCard/CourseList style background does not
    expect(container.querySelector("img")).toBeNull();
    const cover = screen.getByTestId("resume-hero-cover");
    expect(cover).toBeInTheDocument();
  });
});

describe("ResumeHero — ảnh bìa không tin được (D-460 H2)", () => {
  it("quotes a hostile cover URL so it cannot inject declarations", () => {
    const { container } = renderT(
      enrollment({
        course: {
          slug: "toan-10",
          title: "Toán 10",
          coverImage: "https://x.test/a.png);position:fixed;inset:0",
          modules: [{ id: "m1", lessons: [{ id: "l1" }] }],
        },
      }),
    );
    const cover = Array.from(container.querySelectorAll<HTMLElement>("*")).find((el) =>
      getComputedStyle(el).backgroundImage.includes("x.test"),
    );
    expect(cover).toBeDefined();
    expect(getComputedStyle(cover!).position).not.toBe("fixed");
    expect(getComputedStyle(cover!).backgroundImage).toContain(
      'url("https://x.test/a.png);position:fixed;inset:0")',
    );
  });

  it("rejects a javascript: cover URL", () => {
    const { container } = renderT(
      enrollment({
        course: {
          slug: "toan-10",
          title: "Toán 10",
          coverImage: "javascript:alert(1)",
          modules: [{ id: "m1", lessons: [{ id: "l1" }] }],
        },
      }),
    );
    const hasJavascript = Array.from(container.querySelectorAll<HTMLElement>("*")).some((el) =>
      getComputedStyle(el).backgroundImage.includes("javascript"),
    );
    expect(hasJavascript).toBe(false);
  });
});
