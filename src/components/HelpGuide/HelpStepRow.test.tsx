import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpStepRow from "./HelpStepRow";
import type { HelpStep } from "@/configs/help-guide";

const step: HelpStep = {
  id: "step1",
  titleKey: "help.topics.createCourse.steps.step1.title",
  bodyKey: "help.topics.createCourse.steps.step1.body",
};

describe("<HelpStepRow />", () => {
  it("renders the step number, title, and body via the translator", () => {
    const t = (key: string) => `translated:${key}`;
    renderWithProviders(<HelpStepRow step={step} index={0} t={t} />);
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText(`translated:${step.titleKey}`)).toBeInTheDocument();
    expect(screen.getByText(`translated:${step.bodyKey}`)).toBeInTheDocument();
  });

  it("shows the 1-based step number for later indexes", () => {
    const t = (key: string) => key;
    renderWithProviders(<HelpStepRow step={step} index={3} t={t} />);
    expect(screen.getByText("4")).toBeInTheDocument();
  });
});
