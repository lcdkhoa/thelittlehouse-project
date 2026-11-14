import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import ClassroomCrumbsRestPage from "./page";

vi.mock("../ClassroomCrumbs", () => ({
  default: ({ courseId }: { courseId: string }) => (
    <div data-testid="classroom-crumbs" data-course-id={courseId} />
  ),
}));

describe("ClassroomCrumbsRestPage", () => {
  it("passes courseId from params to ClassroomCrumbs", async () => {
    const ui = await ClassroomCrumbsRestPage({
      params: Promise.resolve({ courseId: "c99", rest: ["roster"] }),
    });
    render(ui as ReactNode);

    expect(screen.getByTestId("classroom-crumbs")).toHaveAttribute("data-course-id", "c99");
  });
});
