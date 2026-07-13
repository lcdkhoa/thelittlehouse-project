import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Step, Steps } from "./HelpSteps";

describe("<Steps />", () => {
  it("numbers each Step child starting at 1", () => {
    render(
      <Steps>
        <Step title="First">First body</Step>
        <Step title="Second">Second body</Step>
      </Steps>,
    );

    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("First")).toBeInTheDocument();
    expect(screen.getByText("First body")).toBeInTheDocument();
  });

  it("shows the dashed placeholder frame when a step has no image", () => {
    render(
      <Steps>
        <Step title="No image">Body</Step>
      </Steps>,
    );

    expect(screen.getByTestId("help-step-placeholder")).toBeInTheDocument();
  });

  it("renders a real image when the step has an image id", () => {
    render(
      <Steps>
        <Step title="With image" image="getStarted/create-course-1">
          Body
        </Step>
      </Steps>,
    );

    const img = screen.getByRole("img", { name: "With image" });
    expect(img).toHaveAttribute("src", expect.stringContaining("create-course-1"));
    expect(screen.queryByTestId("help-step-placeholder")).not.toBeInTheDocument();
  });
});
