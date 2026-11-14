import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { renderWithProviders } from "../../../../../test/render";
import CourseMetaRow from "./CourseMetaRow";

describe("CourseMetaRow", () => {
  it("renders slug with copy button and counts", () => {
    renderWithProviders(
      <SnackbarProvider>
        <CourseMetaRow
          slug="intro-to-math"
          modules={3}
          lessons={12}
          locked={2}
          minutes={45}
          readiness={{ ready: 8, total: 12 }}
          activeClassCount={1}
        />
      </SnackbarProvider>,
    );

    expect(screen.getByText("/courses/intro-to-math")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /copy/i })).toBeInTheDocument();
    expect(screen.getByText(/Chapters: 3/i)).toBeInTheDocument();
    expect(screen.getByText("Lessons: 12")).toBeInTheDocument();
    expect(screen.getByText("2 locked")).toBeInTheDocument();
    expect(screen.getByText(/45 min/i)).toBeInTheDocument();
    expect(screen.getByText("8/12 lessons have content")).toBeInTheDocument();
    expect(screen.getByText("Active classes: 1")).toBeInTheDocument();
  });

  it("hides locked, minutes, readiness, and activeClassCount when zero or null", () => {
    renderWithProviders(
      <SnackbarProvider>
        <CourseMetaRow
          slug="empty-course"
          modules={0}
          lessons={0}
          locked={0}
          minutes={0}
          readiness={null}
          activeClassCount={0}
        />
      </SnackbarProvider>,
    );

    expect(screen.getByText("/courses/empty-course")).toBeInTheDocument();
    expect(screen.queryByText(/Chapters:/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Lessons:/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/locked/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/min/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/ready/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/active class/i)).not.toBeInTheDocument();
  });
});
