import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import { Step, Steps } from "./HelpSteps";

describe("<Steps />", () => {
  it("numbers each step from one, in order", () => {
    renderWithProviders(
      <Steps>
        <Step title="First">Do this.</Step>
        <Step title="Second">Then this.</Step>
      </Steps>,
    );

    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("renders a step's screenshot when it has one", () => {
    renderWithProviders(
      <Steps>
        <Step title="Open a quiz lesson" image="quiz/quiz-lesson-editor">
          In the module tree, click "Add question".
        </Step>
      </Steps>,
    );

    expect(screen.getByRole("img", { name: "Open a quiz lesson" })).toBeInTheDocument();
  });

  it("renders no image and no placeholder when a step has none", () => {
    renderWithProviders(
      <Steps>
        <Step title="Set a time limit">How many retries a student gets depends on your plan.</Step>
      </Steps>,
    );

    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByTestId("help-step-placeholder")).not.toBeInTheDocument();
  });
});
