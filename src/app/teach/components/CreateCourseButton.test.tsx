import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import CreateCourseButton from "./CreateCourseButton";

describe("CreateCourseButton", () => {
  it("opens the create-course dialog when the trigger is clicked", async () => {
    renderWithProviders(<CreateCourseButton />);
    await userEvent.click(screen.getByRole("button", { name: "Create course" }));
    expect(screen.getByText("Create a new course")).toBeInTheDocument();
  });
});
