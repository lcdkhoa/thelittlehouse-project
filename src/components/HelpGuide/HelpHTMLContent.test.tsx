import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import HelpHTMLContent from "./HelpHTMLContent";

describe("HelpHTMLContent", () => {
  it("renders the HTML content via dangerouslySetInnerHTML", () => {
    render(
      <HelpHTMLContent content="<h2 id='intro'>Introduction</h2><p>Hello world</p>" />,
    );

    expect(screen.getByRole("heading", { name: "Introduction" })).toBeInTheDocument();
    expect(screen.getByText("Hello world")).toBeInTheDocument();
  });

  it("wraps content in a div with class help-prose", () => {
    const { container } = render(<HelpHTMLContent content="<p>Test</p>" />);

    expect(container.firstChild).toHaveClass("help-prose");
  });

  it("renders empty string without throwing", () => {
    const { container } = render(<HelpHTMLContent content="" />);

    expect(container.firstChild).toBeInTheDocument();
  });
});
