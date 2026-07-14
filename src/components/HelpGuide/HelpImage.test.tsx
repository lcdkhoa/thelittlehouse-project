import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import HelpImage from "./HelpImage";

vi.mock("./imageExists.generated", () => ({
  IMAGE_EXISTS: new Set(["vi/quiz/quiz-lesson-editor"]),
}));

describe("<HelpImage />", () => {
  it("renders the screenshot from /images/help with its alt text", () => {
    renderWithProviders(<HelpImage src="quiz/quiz-lesson-editor" alt="Quiz lesson editor" />, {
      locale: "vi",
    });

    const image = screen.getByRole("img", { name: "Quiz lesson editor" });
    expect(image.getAttribute("src")).toContain("vi%2Fquiz%2Fquiz-lesson-editor");
  });

  it("falls back to the Vietnamese screenshot when the current locale has none", () => {
    renderWithProviders(<HelpImage src="quiz/quiz-lesson-editor" alt="Quiz lesson editor" />, {
      locale: "en",
    });

    const image = screen.getByRole("img", { name: "Quiz lesson editor" });
    expect(image.getAttribute("src")).toContain("vi%2Fquiz%2Fquiz-lesson-editor");
  });

  it("enlarges the screenshot in a dialog when clicked", async () => {
    renderWithProviders(<HelpImage src="quiz/quiz-lesson-editor" alt="Quiz lesson editor" />);

    await userEvent.click(screen.getByRole("button", { name: "Enlarge image" }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("announces the zoomed dialog's name as an image preview, not the close label", async () => {
    renderWithProviders(<HelpImage src="quiz/quiz-lesson-editor" alt="Quiz lesson editor" />);

    await userEvent.click(screen.getByRole("button", { name: "Enlarge image" }));

    expect(screen.getByRole("dialog", { name: "Image preview" })).toBeInTheDocument();
  });
});
