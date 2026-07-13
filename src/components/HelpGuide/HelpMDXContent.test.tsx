import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import HelpMDXContent from "./HelpMDXContent";

describe("<HelpMDXContent />", () => {
  it("compiles a heading with a slug id", async () => {
    const ui = await HelpMDXContent({ content: "## Create your first course" });
    render(ui);

    const heading = screen.getByRole("heading", { name: "Create your first course" });
    expect(heading.id).toBe("create-your-first-course");
  });

  it("renders custom components (Steps/Step) from MDX source", async () => {
    const ui = await HelpMDXContent({
      content: '<Steps>\n  <Step title="Do the thing">Body text.</Step>\n</Steps>',
    });
    render(ui);

    expect(screen.getByText("Do the thing")).toBeInTheDocument();
    expect(screen.getByText("Body text.")).toBeInTheDocument();
  });
});
