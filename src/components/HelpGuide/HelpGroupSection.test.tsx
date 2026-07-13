import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpGroupSection from "./HelpGroupSection";
import type { HelpGroup } from "@/configs/help-guide";

const t = (key: string) => key;

const mixedGroup: HelpGroup = {
  id: "getStarted",
  titleKey: "help.groups.getStarted.title",
  descKey: "help.groups.getStarted.desc",
  topics: [
    {
      id: "createCourse",
      titleKey: "help.topics.createCourse.title",
      steps: [{ id: "step1", titleKey: "t1", bodyKey: "b1" }],
    },
    { id: "moduleTree", titleKey: "help.stubTopics.moduleTree" },
  ],
};

describe("<HelpGroupSection />", () => {
  it("renders the group title/description and uses group.id as the anchor id", () => {
    const { container } = renderWithProviders(<HelpGroupSection group={mixedGroup} t={t} />);
    expect(screen.getByText("help.groups.getStarted.title")).toBeInTheDocument();
    expect(screen.getByText("help.groups.getStarted.desc")).toBeInTheDocument();
    expect(container.querySelector("#getStarted")).not.toBeNull();
  });

  it("routes detailed topics to full cards and stub topics to the stub card", () => {
    renderWithProviders(<HelpGroupSection group={mixedGroup} t={t} />);
    expect(screen.getByText("help.topics.createCourse.title")).toBeInTheDocument();
    expect(screen.getByText("help.stubTopics.moduleTree")).toBeInTheDocument();
  });
});
