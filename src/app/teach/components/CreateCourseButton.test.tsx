import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import CreateCourseButton from "./CreateCourseButton";

// The component uses `useRouter` from nextjs-toploader/app (not next/navigation,
// which test/setup mocks), so stub it here.
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

describe("CreateCourseButton", () => {
  it("opens the create-course dialog when the trigger is clicked", async () => {
    renderWithProviders(<CreateCourseButton />);
    await userEvent.click(screen.getByRole("button", { name: "Create course" }));
    expect(screen.getByText("Create a new course")).toBeInTheDocument();
  });
});
