import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import ClassroomCrumbsIndexPage from "./page";

vi.mock("./ClassroomCrumbs", () => ({
  default: ({ courseId }: { courseId: string }) => (
    <div data-testid="classroom-crumbs" data-course-id={courseId} />
  ),
}));

describe("ClassroomCrumbsIndexPage", () => {
  it("passes courseId from params to ClassroomCrumbs", async () => {
    const ui = await ClassroomCrumbsIndexPage({ params: Promise.resolve({ courseId: "c42" }) });
    render(ui as ReactNode);

    expect(screen.getByTestId("classroom-crumbs")).toHaveAttribute("data-course-id", "c42");
  });
});
