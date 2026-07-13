import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpTopicCard from "./HelpTopicCard";
import type { HelpTopic } from "@/configs/help-guide";

const baseTopic: HelpTopic = {
  id: "createCourse",
  titleKey: "help.topics.createCourse.title",
  noteKey: "help.topics.createCourse.note",
  steps: [
    { id: "step1", titleKey: "help.topics.createCourse.steps.step1.title", bodyKey: "help.topics.createCourse.steps.step1.body" },
    { id: "step2", titleKey: "help.topics.createCourse.steps.step2.title", bodyKey: "help.topics.createCourse.steps.step2.body" },
  ],
};

const t = (key: string) => key;

describe("<HelpTopicCard />", () => {
  it("renders the topic title, note, and one row per step", () => {
    renderWithProviders(<HelpTopicCard topic={baseTopic} t={t} />);
    expect(screen.getByText(baseTopic.titleKey)).toBeInTheDocument();
    expect(screen.getByText(baseTopic.noteKey as string)).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("does not render a tier badge when tierBadge is unset", () => {
    renderWithProviders(<HelpTopicCard topic={baseTopic} t={t} />);
    expect(screen.queryByText("help.tierBadge.premium")).not.toBeInTheDocument();
  });

  it("renders the tier badge label when tierBadge is set", () => {
    renderWithProviders(<HelpTopicCard topic={{ ...baseTopic, tierBadge: "premium" }} t={t} />);
    expect(screen.getByText("help.tierBadge.premium")).toBeInTheDocument();
  });
});
