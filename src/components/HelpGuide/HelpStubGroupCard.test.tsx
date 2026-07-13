import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpStubGroupCard from "./HelpStubGroupCard";
import type { HelpTopic } from "@/configs/help-guide";

const topics: HelpTopic[] = [
  { id: "moduleTree", titleKey: "help.stubTopics.moduleTree" },
  { id: "blockEditor", titleKey: "help.stubTopics.blockEditor" },
];

describe("<HelpStubGroupCard />", () => {
  it("renders one chip per stub topic plus the 'coming soon' note", () => {
    const t = (key: string) => key;
    renderWithProviders(<HelpStubGroupCard topics={topics} t={t} />);
    expect(screen.getByText("help.stubTopics.moduleTree")).toBeInTheDocument();
    expect(screen.getByText("help.stubTopics.blockEditor")).toBeInTheDocument();
    expect(screen.getByText("help.stubNote")).toBeInTheDocument();
  });
});
