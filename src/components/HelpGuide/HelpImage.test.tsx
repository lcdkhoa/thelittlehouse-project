import { describe, expect, it } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import HelpImage from "./HelpImage";

describe("<HelpImage />", () => {
  it("renders the screenshot from /images/help with its alt text", () => {
    renderWithProviders(<HelpImage src="quiz/question-type-picker" alt="Pick a question type" />);

    const image = screen.getByRole("img", { name: "Pick a question type" });
    expect(image.getAttribute("src")).toContain("quiz%2Fquestion-type-picker");
  });

  it("enlarges the screenshot in a dialog when clicked", async () => {
    renderWithProviders(<HelpImage src="quiz/question-type-picker" alt="Pick a question type" />);

    await userEvent.click(screen.getByRole("button", { name: "Enlarge image" }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("announces the zoomed dialog's name as an image preview, not the close label", async () => {
    renderWithProviders(<HelpImage src="quiz/question-type-picker" alt="Pick a question type" />);

    await userEvent.click(screen.getByRole("button", { name: "Enlarge image" }));

    expect(screen.getByRole("dialog", { name: "Image preview" })).toBeInTheDocument();
  });
});
